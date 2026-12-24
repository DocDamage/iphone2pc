import crypto from "node:crypto";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { encryptTransferChunk } from "./crypto-utils.js";
import {
  requestSignature,
  RequestSignatureVerifier,
  SIGNATURE_WINDOW_MS,
  signRequest
} from "./request-signing.js";
import { StateStore } from "./store.js";
import { SyncService } from "./sync-service.js";
import { signedFetch } from "./test-support/signed-fetch.js";
import { TransferService } from "./transfer-service.js";
import type { AppSettings } from "./types.js";

const cleanup: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const action of cleanup.splice(0).reverse()) await action();
});

const DEVICE_ID = "11111111-2222-4333-8444-555555555555";

async function availablePort(): Promise<number> {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

async function createHarness(settings: Partial<AppSettings> = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "pocketdock-reliability-"));
  const mobile = path.join(root, "mobile");
  await mkdir(mobile);
  await writeFile(path.join(mobile, "index.html"), "PocketDock");
  const store = new StateStore(path.join(root, "data"));
  await store.load();
  await store.updateSettings({
    destinationDirectory: path.join(root, "downloads"),
    port: await availablePort(),
    ...settings
  });
  const service = new TransferService(store, mobile, path.join(root, "data"));
  await service.start();
  cleanup.push(async () => {
    await service.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  const baseUrl = `http://127.0.0.1:${service.getConnectionInfo().port}`;
  const paired = await (
    await signedFetch(`${baseUrl}/api/pair`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pin: service.getConnectionInfo().pin,
        deviceId: DEVICE_ID,
        deviceName: "Test iPhone",
        platform: "ios"
      })
    })
  ).json() as { token: string; refreshToken: string };
  const device = store.getTrustedDevices()[0];
  await service.updateTrustedDevicePermissions(DEVICE_ID, {
    ...device.permissions,
    automaticBackup: true
  });
  const key = store.getDeviceTransferKey(DEVICE_ID)!;
  const headers = { Authorization: `Bearer ${paired.token}`, "Content-Type": "application/json" };

  const start = async (name: string, content: Buffer, extra: Record<string, unknown> = {}) =>
    (await (
      await signedFetch(`${baseUrl}/api/uploads`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          name,
          size: content.length,
          type: "text/plain",
          lastModified: 1_600_000_000_000,
          relativePath: name,
          encrypted: true,
          protocolVersion: 2,
          ...extra
        })
      })
    ).json()) as { id: string; offset: number };
  const put = (id: string, content: Buffer, offset = 0) => {
    const chunk = encryptTransferChunk(key, id, offset, content);
    return signedFetch(`${baseUrl}/api/uploads/${id}?offset=${offset}`, {
      method: "PUT",
      headers: {
        Authorization: headers.Authorization,
        "Content-Type": "application/octet-stream",
        "X-PocketDock-IV": chunk.iv,
        "X-PocketDock-Plain-Length": String(content.length)
      },
      body: Uint8Array.from(chunk.payload).buffer
    });
  };
  const complete = (id: string, content: Buffer) =>
    signedFetch(`${baseUrl}/api/uploads/${id}/complete`, {
      method: "POST",
      headers,
      body: JSON.stringify({ sha256: crypto.createHash("sha256").update(content).digest("hex") })
    });
  const upload = async (name: string, text: string, extra: Record<string, unknown> = {}) => {
    const content = Buffer.from(text);
    const { id } = await start(name, content, extra);
    expect((await put(id, content)).status).toBe(200);
    const response = await complete(id, content);
    expect(response.status).toBe(200);
    return (await response.json()) as { duplicate: boolean; savedAs: string };
  };
  return { root, store, service, baseUrl, paired, key, headers, start, put, complete, upload };
}

describe("folder sync uploads", () => {
  it("lands at the exact path and archives the replaced PC copy, whatever the receive settings", async () => {
    const harness = await createHarness({
      conflictPolicy: "rename",
      organizeMode: "type",
      duplicatePolicy: "skip-identical"
    });
    const folder = path.join(harness.root, "synced");
    const profile = await new SyncService(harness.store).createProfile(folder, "Docs");
    await writeFile(path.join(folder, "doc.txt"), "old PC version");

    // The same bytes already exist elsewhere, which used to skip the synced copy.
    await harness.upload("elsewhere.txt", "phone version");
    const result = await harness.upload("doc.txt", "phone version", { syncProfileId: profile.id });

    expect(result).toMatchObject({ duplicate: false, savedAs: "doc.txt" });
    expect((await readdir(folder)).sort()).toEqual([".pocketdock-archive", "doc.txt"]);
    expect(await readFile(path.join(folder, "doc.txt"), "utf8")).toBe("phone version");
    const archive = path.join(folder, ".pocketdock-archive");
    const [stamp] = await readdir(archive);
    expect(await readFile(path.join(archive, stamp, "doc.txt"), "utf8")).toBe("old PC version");
  });
});

describe("upload reliability", () => {
  it("answers a repeated completion with the first result and keeps the file date", async () => {
    const harness = await createHarness();
    const content = Buffer.from("photo");
    const { id } = await harness.start("photo.txt", content);
    await harness.put(id, content);
    const [first, second] = await Promise.all([
      harness.complete(id, content),
      harness.complete(id, content)
    ]);
    const later = await harness.complete(id, content);
    const bodies = await Promise.all([first.json(), second.json(), later.json()]);
    expect([first.status, second.status, later.status]).toEqual([200, 200, 200]);
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toEqual(bodies[0]);
    const downloads = path.join(harness.root, "downloads");
    expect(await readdir(downloads)).toEqual(["photo.txt"]);
    expect((await stat(path.join(downloads, "photo.txt"))).mtimeMs).toBe(1_600_000_000_000);
  });

  it("leaves nothing behind when a transfer is cancelled while a chunk is arriving", async () => {
    const harness = await createHarness();
    const content = crypto.randomBytes(4 * 1024 * 1024);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const { id } = await harness.start(`big-${attempt}.bin`, content);
      const sending = harness.put(id, content);
      await new Promise((resolve) => setTimeout(resolve, attempt * 4));
      await harness.service.cancelTransfer(id);
      await sending;
    }
    expect(harness.service.getActiveTransfers()).toEqual([]);
    const staging = path.join(harness.root, "data", "staging");
    expect(await readdir(staging)).toEqual([]);
  });
});

describe("request signing", () => {
  it("refuses a stolen token, a replay, a changed body, and an unsigned reconnect", async () => {
    const harness = await createHarness();
    const me = `${harness.baseUrl}/api/me`;
    const auth = { Authorization: harness.headers.Authorization };
    expect((await signedFetch(me, { headers: auth })).status).toBe(200);

    const unsigned = await fetch(me, { headers: auth });
    expect(unsigned.status).toBe(401);
    expect(await unsigned.json()).toMatchObject({ code: "SIGNATURE_REQUIRED" });

    const cookie = await fetch(me, {
      headers: { Cookie: `pocketdock_session=${harness.paired.token}` }
    });
    expect(cookie.status).toBe(401);

    const signed = { ...auth, ...signRequest(harness.key, "GET", "/api/me") };
    expect((await fetch(me, { headers: signed })).status).toBe(200);
    expect((await fetch(me, { headers: signed })).status).toBe(401);

    const body = JSON.stringify({ name: "a.txt", size: 1 });
    const changed = await fetch(`${harness.baseUrl}/api/uploads`, {
      method: "POST",
      headers: { ...harness.headers, ...signRequest(harness.key, "POST", "/api/uploads", body) },
      body: body.replace("a.txt", "b.txt")
    });
    expect(changed.status).toBe(401);

    const credentials = JSON.stringify({
      deviceId: DEVICE_ID,
      refreshToken: harness.paired.refreshToken
    });
    const reconnect = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: credentials
    };
    expect((await fetch(`${harness.baseUrl}/api/reconnect`, reconnect)).status).toBe(401);
    expect((await signedFetch(`${harness.baseUrl}/api/reconnect`, reconnect)).status).toBe(200);
  });

  it("reports the PC's time when a phone's clock is wrong", async () => {
    const harness = await createHarness();
    const skewed = Date.now() - SIGNATURE_WINDOW_MS - 60_000;
    const response = await fetch(`${harness.baseUrl}/api/me`, {
      headers: {
        Authorization: harness.headers.Authorization,
        ...signRequest(harness.key, "GET", "/api/me", undefined, skewed)
      }
    });
    expect(response.status).toBe(401);
    const problem = (await response.json()) as { code: string; serverTime: number };
    expect(problem.code).toBe("CLOCK_SKEW");
    expect(Math.abs(problem.serverTime - Date.now())).toBeLessThan(10_000);
  });

  it("matches the vector shared with the browser and iOS clients", async () => {
    // RequestSignerTests.swift checks the same values.
    const key = Buffer.from(Array.from({ length: 32 }, (_, index) => index)).toString("base64url");
    const parts = {
      method: "POST",
      target: "/api/sync/abc/file?path=A%20%26%20B.txt",
      timestamp: 1_800_000_000_000,
      nonce: "0123456789abcdef",
      contentHash: crypto.createHash("sha256").update("{}").digest("hex")
    };
    const expected = requestSignature(key, parts);
    expect(expected).toMatchInlineSnapshot(`"bbee79669a991ae4617fbf84e3ce3a1756523468e96e665b88484e1ed524ab84"`);

    const sandbox: Record<string, any> = { Uint8Array, TextEncoder, crypto: crypto.webcrypto };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(await readFile("public/mobile/mobile-crypto.js", "utf8"), sandbox);
    const { hmacSha256, sha256 } = sandbox.PocketDockCrypto;
    const encode = (text: string) => new TextEncoder().encode(text);
    const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
    const signingKey = hmacSha256(
      Uint8Array.from(Buffer.from(key, "base64url")),
      encode("PocketDock request signing v1")
    );
    const message = [
      parts.method, parts.target, parts.timestamp, parts.nonce, hex(sha256(encode("{}")))
    ].join("\n");
    expect(hex(hmacSha256(signingKey, encode(message)))).toBe(expected);
  });

  it("does not accept a signature made with another device's key", () => {
    const [mine, theirs] = [0, 1].map(() => crypto.randomBytes(32).toString("base64url"));
    const signed = signRequest(theirs, "GET", "/api/me") as unknown as Record<string, string>;
    const lower = Object.fromEntries(
      Object.entries(signed).map(([name, value]) => [name.toLowerCase(), value])
    );
    const result = new RequestSignatureVerifier().verify(mine, {
      method: "GET",
      target: "/api/me",
      header: (name) => lower[name]
    });
    expect(result).toEqual({ failure: "SIGNATURE_INVALID" });
  });
});