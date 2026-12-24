import net from "node:net";
import tls from "node:tls";
import type { Duplex } from "node:stream";

/**
 * Read-only access to an iPhone's media folder over USB.
 *
 * Talks to Apple's own USB service (installed with iTunes or Apple Devices), the
 * same way iTunes does. It uses the trust the user already granted this PC and
 * only implements listing, inspecting, and reading, so it cannot change the phone.
 */

const USBMUX_PORT = 27015;
const LOCKDOWN_PORT = 62078;
const AFC_MAGIC = Buffer.from("CFA6LPAA", "latin1");
const AFC_HEADER_BYTES = 40;
const AFC_READ_BYTES = 1024 * 1024;
const MAX_MESSAGE_BYTES = 64 * 1024 * 1024;
const TIMEOUT_MS = 20_000;

const AFC = {
  status: 1,
  data: 2,
  readDirectory: 3,
  fileInfo: 10,
  open: 13,
  openResult: 14,
  read: 15,
  close: 20
} as const;

export type PlistValue =
  | string
  | number
  | boolean
  | Buffer
  | PlistValue[]
  | { [key: string]: PlistValue };
export type PlistDictionary = { [key: string]: PlistValue };

export class AppleDeviceError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "AppleDeviceError";
  }
}

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function unescapeXml(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|quot|apos|amp);/gi, (_match, entity: string) => {
    if (entity[0] === "#") {
      const hex = entity[1]?.toLowerCase() === "x";
      return String.fromCodePoint(Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10));
    }
    return { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" }[entity.toLowerCase()] ?? "";
  });
}

export function buildPlist(values: Record<string, string | number | boolean>): Buffer {
  const body = Object.entries(values)
    .map(([key, value]) => {
      const node = typeof value === "string"
        ? `<string>${escapeXml(value)}</string>`
        : typeof value === "number" ? `<integer>${value}</integer>` : value ? "<true/>" : "<false/>";
      return `<key>${escapeXml(key)}</key>${node}`;
    })
    .join("");
  return Buffer.from(
    `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>${body}</dict></plist>\n`
  );
}

/** Parses the XML property lists Apple's USB service and the phone reply with. */
export function parsePlist(source: Buffer | string): PlistValue {
  const xml = source.toString("utf8").replace(/<!--[\s\S]*?-->/g, "");
  const tokens = /<(\/?)([a-zA-Z]+)[^>]*?(\/?)>([^<]*)/g;
  const start = xml.search(/<plist[\s>]/);
  if (start < 0) throw new AppleDeviceError("protocol", "The iPhone sent an unreadable reply.");
  tokens.lastIndex = start;
  const next = () => {
    const match = tokens.exec(xml);
    if (!match) throw new AppleDeviceError("protocol", "The iPhone sent an incomplete reply.");
    return { closing: match[1] === "/", name: match[2]!, empty: match[3] === "/", text: match[4]! };
  };
  type Token = ReturnType<typeof next>;
  const read = (token: Token): PlistValue => {
    if (token.name === "true" || token.name === "false") {
      if (!token.empty) next();
      return token.name === "true";
    }
    if (token.name === "dict") {
      const result: PlistDictionary = Object.create(null) as PlistDictionary;
      if (token.empty) return result;
      for (let key = next(); !key.closing; key = next()) {
        if (!key.empty) next();
        result[unescapeXml(key.text)] = read(next());
      }
      return result;
    }
    if (token.name === "array") {
      const result: PlistValue[] = [];
      if (token.empty) return result;
      for (let item = next(); !item.closing; item = next()) result.push(read(item));
      return result;
    }
    if (!token.empty) next();
    const text = token.empty ? "" : token.text;
    if (token.name === "integer" || token.name === "real") return Number(text);
    if (token.name === "data") return Buffer.from(text.replace(/\s/g, ""), "base64");
    return unescapeXml(text);
  };
  next();
  return read(next());
}

function dictionary(value: PlistValue | undefined): PlistDictionary {
  if (!value || typeof value !== "object" || Array.isArray(value) || Buffer.isBuffer(value)) {
    throw new AppleDeviceError("protocol", "The iPhone sent an unexpected reply.");
  }
  return value;
}

/** Reads exact byte counts from a socket, with a timeout so a locked phone cannot hang the app. */
class ByteStream {
  private chunks: Buffer[] = [];
  private buffered = 0;
  private failure: Error | null = null;
  private wake: (() => void) | null = null;
  private readonly onData = (chunk: Buffer) => {
    this.chunks.push(chunk);
    this.buffered += chunk.length;
    this.wake?.();
  };
  private readonly onEnd = () => this.fail(
    new AppleDeviceError("disconnected", "The iPhone disconnected. Reconnect the cable and try again.")
  );
  private readonly onError = (error: Error) => this.fail(error);

  constructor(readonly socket: Duplex) {
    socket.on("data", this.onData).on("close", this.onEnd).on("error", this.onError);
  }

  private fail(error: Error): void {
    this.failure ??= error;
    this.wake?.();
  }

  async read(length: number): Promise<Buffer> {
    if (length > MAX_MESSAGE_BYTES) {
      throw new AppleDeviceError("protocol", "The iPhone sent an oversized reply.");
    }
    while (this.buffered < length) {
      if (this.failure) throw this.failure;
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          this.wake = null;
          reject(new AppleDeviceError(
            "timeout",
            "The iPhone stopped responding. Unlock it, keep its screen on, and try again."
          ));
        }, TIMEOUT_MS);
        this.wake = () => {
          clearTimeout(timer);
          this.wake = null;
          resolve();
        };
      });
    }
    const all = this.chunks.length === 1 ? this.chunks[0]! : Buffer.concat(this.chunks);
    this.chunks = all.length > length ? [all.subarray(length)] : [];
    this.buffered = all.length - length;
    return all.subarray(0, length);
  }

  write(data: Buffer): void {
    this.socket.write(data);
  }

  /** Hands the raw socket over, for example to start TLS on it. */
  release(): Duplex {
    this.socket.off("data", this.onData).off("close", this.onEnd).off("error", this.onError);
    this.socket.pause();
    return this.socket;
  }

  close(): void {
    this.socket.destroy();
  }
}

async function openMux(): Promise<ByteStream> {
  const socket = net.connect(USBMUX_PORT, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("error", () => reject(new AppleDeviceError(
      "service-missing",
      "Apple's USB service is not running. Open iTunes or Apple Devices once, then try again."
    )));
  });
  return new ByteStream(socket);
}

async function muxRequest(
  stream: ByteStream,
  message: Record<string, string | number | boolean>
): Promise<PlistDictionary> {
  const body = buildPlist({
    ...message,
    ClientVersionString: "PocketDock",
    ProgName: "PocketDock",
    kLibUSBMuxVersion: 3
  });
  const header = Buffer.alloc(16);
  header.writeUInt32LE(body.length + 16, 0);
  header.writeUInt32LE(1, 4);
  header.writeUInt32LE(8, 8);
  header.writeUInt32LE(1, 12);
  stream.write(Buffer.concat([header, body]));
  const length = (await stream.read(16)).readUInt32LE(0);
  return dictionary(parsePlist(await stream.read(Math.max(0, length - 16))));
}

export interface AppleUsbDevice {
  deviceId: number;
  udid: string;
}

export async function listAppleUsbDevices(): Promise<AppleUsbDevice[]> {
  const stream = await openMux();
  try {
    const reply = await muxRequest(stream, { MessageType: "ListDevices" });
    const devices = Array.isArray(reply.DeviceList) ? reply.DeviceList : [];
    return devices.flatMap((entry) => {
      const device = dictionary(entry);
      const properties = dictionary(device.Properties);
      return properties.ConnectionType === "USB"
        ? [{ deviceId: Number(device.DeviceID), udid: String(properties.SerialNumber) }]
        : [];
    });
  } finally {
    stream.close();
  }
}

async function connectToDevice(deviceId: number, port: number): Promise<ByteStream> {
  const stream = await openMux();
  const reply = await muxRequest(stream, {
    MessageType: "Connect",
    DeviceID: deviceId,
    // The service expects the port in network byte order.
    PortNumber: ((port & 0xff) << 8) | (port >> 8)
  });
  if (reply.Number !== 0) {
    stream.close();
    throw new AppleDeviceError("connect", "The iPhone refused the connection. Unlock it and try again.");
  }
  return stream;
}

interface PairRecord {
  hostId: string;
  systemBuid: string;
  certificate: Buffer;
  privateKey: Buffer;
}

async function readPairRecord(udid: string): Promise<PairRecord> {
  const stream = await openMux();
  try {
    const reply = await muxRequest(stream, { MessageType: "ReadPairRecord", PairRecordID: udid });
    if (!Buffer.isBuffer(reply.PairRecordData)) {
      throw new AppleDeviceError(
        "not-trusted",
        "This PC is not trusted yet. Unlock the iPhone, open iTunes or Apple Devices, and tap Trust."
      );
    }
    const record = dictionary(parsePlist(reply.PairRecordData));
    if (!Buffer.isBuffer(record.HostCertificate) || !Buffer.isBuffer(record.HostPrivateKey)) {
      throw new AppleDeviceError("not-trusted", "This PC's trust record is incomplete. Reconnect and tap Trust.");
    }
    return {
      hostId: String(record.HostID),
      systemBuid: String(record.SystemBUID),
      certificate: record.HostCertificate,
      privateKey: record.HostPrivateKey
    };
  } finally {
    stream.close();
  }
}

/** The peer is the phone on the other end of the USB cable, authenticated by the pair record. */
async function startTls(stream: ByteStream, pair: PairRecord): Promise<ByteStream> {
  const secure = tls.connect({
    socket: stream.release(),
    cert: pair.certificate,
    key: pair.privateKey,
    // Apple devices present a self-signed certificate created while pairing.
    rejectUnauthorized: false
  });
  await new Promise<void>((resolve, reject) => {
    secure.once("secureConnect", resolve);
    secure.once("error", reject);
  });
  return new ByteStream(secure);
}

async function lockdownRequest(
  stream: ByteStream,
  message: Record<string, string | number | boolean>
): Promise<PlistDictionary> {
  const body = buildPlist({ Label: "PocketDock", ...message });
  const header = Buffer.alloc(4);
  header.writeUInt32BE(body.length);
  stream.write(Buffer.concat([header, body]));
  const reply = dictionary(parsePlist(await stream.read((await stream.read(4)).readUInt32BE(0))));
  if (reply.Error) {
    const code = String(reply.Error);
    throw new AppleDeviceError(
      code,
      code === "PasswordProtected"
        ? "Unlock the iPhone, keep its screen on, and try again."
        : code === "InvalidHostID" || code === "PairingDialogResponsePending"
          ? "Unlock the iPhone, tap Trust, and try again."
          : `The iPhone reported ${code}.`
    );
  }
  return reply;
}

export interface AppleFileInfo {
  size: number;
  isDirectory: boolean;
  modifiedAt: Date | null;
}

export class AppleMediaReader {
  private packet = 0;
  private queue: Promise<unknown> = Promise.resolve();

  private constructor(
    private readonly stream: ByteStream,
    private readonly control: ByteStream
  ) {}

  static async open(device: AppleUsbDevice): Promise<AppleMediaReader> {
    const pair = await readPairRecord(device.udid);
    let control = await connectToDevice(device.deviceId, LOCKDOWN_PORT);
    try {
      const session = await lockdownRequest(control, {
        Request: "StartSession",
        HostID: pair.hostId,
        SystemBUID: pair.systemBuid
      });
      if (session.EnableSessionSSL) control = await startTls(control, pair);
      const service = await lockdownRequest(control, {
        Request: "StartService",
        Service: "com.apple.afc"
      });
      let stream = await connectToDevice(device.deviceId, Number(service.Port));
      if (service.EnableServiceSSL) stream = await startTls(stream, pair);
      return new AppleMediaReader(stream, control);
    } catch (error) {
      control.close();
      throw error;
    }
  }

  close(): void {
    this.stream.close();
    this.control.close();
  }

  async list(directory: string): Promise<string[]> {
    const data = await this.request(AFC.readDirectory, pathBytes(directory));
    return strings(data).filter((name) => name && name !== "." && name !== "..");
  }

  async info(file: string): Promise<AppleFileInfo> {
    const values = strings(await this.request(AFC.fileInfo, pathBytes(file)));
    const info = new Map<string, string>();
    for (let index = 0; index + 1 < values.length; index += 2) {
      info.set(values[index]!, values[index + 1]!);
    }
    const modified = Number(info.get("st_mtime") ?? 0) / 1e6;
    return {
      size: Number(info.get("st_size") ?? 0),
      isDirectory: info.get("st_ifmt") === "S_IFDIR",
      modifiedAt: modified > 0 ? new Date(modified) : null
    };
  }

  async *read(file: string): AsyncGenerator<Buffer> {
    const mode = Buffer.alloc(8);
    mode.writeBigUInt64LE(1n); // read-only
    const handle = Buffer.from(
      (await this.request(AFC.open, Buffer.concat([mode, pathBytes(file)]))).subarray(0, 8)
    );
    try {
      const size = Buffer.alloc(8);
      size.writeBigUInt64LE(BigInt(AFC_READ_BYTES));
      for (;;) {
        const chunk = await this.request(AFC.read, Buffer.concat([handle, size]));
        if (!chunk.length) return;
        yield chunk;
      }
    } finally {
      await this.request(AFC.close, handle).catch(() => undefined);
    }
  }

  private request(operation: number, payload: Buffer): Promise<Buffer> {
    const run = async () => {
      const header = Buffer.alloc(AFC_HEADER_BYTES);
      AFC_MAGIC.copy(header);
      const length = BigInt(AFC_HEADER_BYTES + payload.length);
      header.writeBigUInt64LE(length, 8);
      header.writeBigUInt64LE(length, 16);
      header.writeBigUInt64LE(BigInt(++this.packet), 24);
      header.writeBigUInt64LE(BigInt(operation), 32);
      this.stream.write(Buffer.concat([header, payload]));
      const reply = await this.stream.read(AFC_HEADER_BYTES);
      if (!reply.subarray(0, 8).equals(AFC_MAGIC)) {
        throw new AppleDeviceError("protocol", "The iPhone sent an unexpected file reply.");
      }
      const type = Number(reply.readBigUInt64LE(32));
      const body = await this.stream.read(Number(reply.readBigUInt64LE(8)) - AFC_HEADER_BYTES);
      if (type === AFC.status) {
        const status = Number(body.readBigUInt64LE(0));
        if (status !== 0) {
          throw new AppleDeviceError(
            status === 8 ? "not-found" : `afc-${status}`,
            status === 8 ? "That file is not on the iPhone." : `The iPhone could not read a file (${status}).`
          );
        }
        return Buffer.alloc(0);
      }
      return body;
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }
}

function pathBytes(value: string): Buffer {
  return Buffer.from(`${value}\0`, "utf8");
}

function strings(data: Buffer): string[] {
  return data.toString("utf8").split("\0");
}
