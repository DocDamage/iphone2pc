import crypto from "node:crypto";
import path from "node:path";
import { createReadStream, createWriteStream } from "node:fs";
import {
  appendFile,
  copyFile,
  mkdir,
  open,
  readFile,
  rename,
  rm,
  stat,
  writeFile
} from "node:fs/promises";
import { z } from "zod";
import { pipeline } from "node:stream/promises";
import { ensureDirectory, sanitizeFileName, uniqueFilePath } from "./file-utils.js";
import { sha256File } from "./crypto-utils.js";
import { StateStore } from "./store.js";
import type { VaultItem } from "./types.js";

const MAGIC = Buffer.from("PDVAULT1", "ascii");
const HEADER_SIZE = MAGIC.length + 12;
const TAG_SIZE = 16;
const BACKUP_MANIFEST = "vault-backup.json";
const BACKUP_AAD = Buffer.from("PocketDock Vault Backup v1", "utf8");

const backupManifestSchema = z.object({
  format: z.literal("pocketdock-vault-backup"),
  version: z.literal(1),
  salt: z.string().min(16).max(100),
  keyCheck: z.string().min(16).max(100),
  nonce: z.string().max(100),
  tag: z.string().max(100),
  items: z.string()
});

const backupItemsSchema = z.array(
  z.object({
    id: z.uuid(),
    name: z.string().min(1).max(500),
    size: z.number().int().nonnegative(),
    mimeType: z.string().max(200),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    createdAt: z.string().max(100)
  })
);

function mimeTypeFor(fileName: string): string {
  const extension = path.extname(fileName).toLowerCase();
  const types: Record<string, string> = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".heic": "image/heic",
    ".mov": "video/quicktime",
    ".mp4": "video/mp4",
    ".wav": "audio/wav",
    ".mp3": "audio/mpeg",
    ".flac": "audio/flac",
    ".pdf": "application/pdf",
    ".zip": "application/zip",
    ".txt": "text/plain"
  };
  return types[extension] ?? "application/octet-stream";
}

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  if (passphrase.length < 10) throw new Error("Use a vault passphrase with at least 10 characters.");
  return crypto.scryptSync(passphrase, salt, 32, {
    N: 2 ** 15,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024
  });
}

function keyCheck(key: Buffer): string {
  return crypto.createHmac("sha256", key).update("PocketDock Vault 2.5").digest("base64url");
}

export class VaultService {
  private key: Buffer | null = null;
  private unlockedUntil = 0;

  constructor(
    private readonly store: StateStore,
    private readonly vaultDirectory: string
  ) {}

  async initialize(passphrase: string): Promise<void> {
    if (this.store.getVaultMetadata()) throw new Error("The vault is already initialized.");
    const salt = crypto.randomBytes(16);
    const key = deriveKey(passphrase, salt);
    await ensureDirectory(this.vaultDirectory);
    this.store.setVaultMetadata({
      salt: salt.toString("base64url"),
      keyCheck: keyCheck(key)
    });
    this.setUnlockedKey(key);
  }

  unlock(passphrase: string): void {
    const metadata = this.store.getVaultMetadata();
    if (!metadata) throw new Error("Initialize the vault first.");
    const key = deriveKey(passphrase, Buffer.from(metadata.salt, "base64url"));
    const expected = Buffer.from(metadata.keyCheck);
    const actual = Buffer.from(keyCheck(key));
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
      key.fill(0);
      throw new Error("The vault passphrase is incorrect.");
    }
    this.setUnlockedKey(key);
  }

  lock(): void {
    this.key?.fill(0);
    this.key = null;
    this.unlockedUntil = 0;
  }

  isUnlocked(): boolean {
    if (!this.key || this.unlockedUntil < Date.now()) {
      this.lock();
      return false;
    }
    return true;
  }

  async addFiles(filePaths: string[]): Promise<void> {
    const key = this.requireKey();
    await ensureDirectory(this.vaultDirectory);
    for (const filePath of filePaths) {
      const info = await stat(filePath);
      if (!info.isFile()) continue;
      const id = crypto.randomUUID();
      const name = sanitizeFileName(path.basename(filePath));
      const encryptedPath = path.join(this.vaultDirectory, `${id}.pdvault`);
      const nonce = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce);
      cipher.setAAD(Buffer.from(`${id}:${name}:${info.size}`, "utf8"));
      const output = createWriteStream(encryptedPath, { flags: "wx" });
      output.write(Buffer.concat([MAGIC, nonce]));
      try {
        await pipeline(createReadStream(filePath), cipher, output);
        await appendFile(encryptedPath, cipher.getAuthTag());
        const item: VaultItem = {
          id,
          name,
          encryptedPath,
          size: info.size,
          mimeType: mimeTypeFor(name),
          sha256: await sha256File(filePath),
          createdAt: new Date().toISOString(),
          sourcePath: filePath
        };
        await this.store.upsertVaultItem(item);
      } catch (error) {
        await rm(encryptedPath, { force: true });
        throw error;
      }
    }
    this.refreshAutoLock();
  }

  async exportItem(id: string, destinationDirectory: string): Promise<string> {
    const key = this.requireKey();
    const item = this.store.getVaultItems().find((entry) => entry.id === id);
    if (!item) throw new Error("Vault item not found.");
    await ensureDirectory(destinationDirectory);
    const destination = await uniqueFilePath(path.join(destinationDirectory, item.name));
    const { decipher, end } = await openContainer(item.encryptedPath, item, key);
    try {
      await pipeline(
        createReadStream(item.encryptedPath, {
          start: HEADER_SIZE,
          end
        }),
        decipher,
        createWriteStream(destination, { flags: "wx" })
      );
      const digest = await sha256File(destination);
      if (digest !== item.sha256) {
        await rm(destination, { force: true });
        throw new Error("Vault export integrity verification failed.");
      }
    } catch (error) {
      await rm(destination, { force: true });
      throw error;
    }
    this.refreshAutoLock();
    return destination;
  }

  /**
   * Copies the vault without decrypting any file. File names are encrypted too, so the
   * folder can be kept on another drive and opened only with the vault passphrase.
   */
  async exportBackup(destinationDirectory: string): Promise<string> {
    const key = this.requireKey();
    const metadata = this.store.getVaultMetadata();
    if (!metadata) throw new Error("Initialize the vault first.");
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    const folder = path.join(destinationDirectory, `PocketDock Vault Backup ${stamp}`);
    await mkdir(folder);
    try {
      const items = this.store.getVaultItems();
      for (const item of items) {
        const copy = path.join(folder, `${item.id}.pdvault`);
        await copyFile(item.encryptedPath, copy);
        await this.verifyContainer(copy, item, key);
      }
      const nonce = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce);
      cipher.setAAD(BACKUP_AAD);
      const list = items.map(({ id, name, size, mimeType, sha256, createdAt }) => ({
        id, name, size, mimeType, sha256, createdAt
      }));
      const encrypted = Buffer.concat([
        cipher.update(JSON.stringify(list), "utf8"),
        cipher.final()
      ]);
      // Written last: a folder without it is an interrupted backup.
      await writeFile(
        path.join(folder, BACKUP_MANIFEST),
        JSON.stringify({
          format: "pocketdock-vault-backup",
          version: 1,
          salt: metadata.salt,
          keyCheck: metadata.keyCheck,
          nonce: nonce.toString("base64url"),
          tag: cipher.getAuthTag().toString("base64url"),
          items: encrypted.toString("base64url")
        }),
        "utf8"
      );
    } catch (error) {
      await rm(folder, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }
    this.refreshAutoLock();
    return folder;
  }

  /** Adds missing files from a backup. Nothing already in the vault is changed. */
  async importBackup(folder: string, passphrase?: string): Promise<number> {
    let manifest: z.infer<typeof backupManifestSchema>;
    try {
      manifest = backupManifestSchema.parse(
        JSON.parse(await readFile(path.join(folder, BACKUP_MANIFEST), "utf8"))
      );
    } catch {
      throw new Error("That folder is not a complete PocketDock vault backup.");
    }
    const metadata = this.store.getVaultMetadata();
    if (metadata && (metadata.salt !== manifest.salt || metadata.keyCheck !== manifest.keyCheck)) {
      throw new Error("This backup belongs to a different vault, so it cannot be merged here.");
    }
    // Copied so that locking the vault meanwhile cannot erase the key mid-restore.
    const key = passphrase
      ? deriveKey(passphrase, Buffer.from(manifest.salt, "base64url"))
      : Buffer.from(this.requireKey());
    try {
      const expected = Buffer.from(manifest.keyCheck);
      const actual = Buffer.from(keyCheck(key));
      if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
        throw new Error("The vault passphrase is incorrect.");
      }
      const decipher = crypto.createDecipheriv(
        "aes-256-gcm",
        key,
        Buffer.from(manifest.nonce, "base64url"),
        { authTagLength: TAG_SIZE }
      );
      decipher.setAAD(BACKUP_AAD);
      decipher.setAuthTag(Buffer.from(manifest.tag, "base64url"));
      const items = backupItemsSchema.parse(
        JSON.parse(
          Buffer.concat([
            decipher.update(Buffer.from(manifest.items, "base64url")),
            decipher.final()
          ]).toString("utf8")
        )
      );
      await ensureDirectory(this.vaultDirectory);
      if (!metadata) {
        this.store.setVaultMetadata({ salt: manifest.salt, keyCheck: manifest.keyCheck });
      }
      const present = new Set(this.store.getVaultItems().map((item) => item.id));
      let restored = 0;
      for (const item of items) {
        if (present.has(item.id)) continue;
        const encryptedPath = path.join(this.vaultDirectory, `${item.id}.pdvault`);
        const partial = `${encryptedPath}.part`;
        try {
          await copyFile(path.join(folder, `${item.id}.pdvault`), partial);
          await this.verifyContainer(partial, item, key);
          await rename(partial, encryptedPath);
        } finally {
          await rm(partial, { force: true });
        }
        await this.store.upsertVaultItem({ ...item, encryptedPath });
        restored += 1;
      }
      if (passphrase) this.setUnlockedKey(Buffer.from(key));
      else this.refreshAutoLock();
      return restored;
    } finally {
      key.fill(0);
    }
  }

  async removeItem(id: string): Promise<void> {
    this.requireKey();
    const item = this.store.getVaultItems().find((entry) => entry.id === id);
    if (!item) return;
    await rm(item.encryptedPath, { force: true });
    await this.store.removeVaultItem(id);
    this.refreshAutoLock();
  }

  private async verifyContainer(
    filePath: string,
    item: Pick<VaultItem, "id" | "name" | "size" | "sha256">,
    key: Buffer
  ): Promise<void> {
    const { decipher, end } = await openContainer(filePath, item, key);
    const hash = crypto.createHash("sha256");
    await pipeline(
      createReadStream(filePath, { start: HEADER_SIZE, end }),
      decipher,
      async (chunks: AsyncIterable<Buffer>) => {
        for await (const chunk of chunks) hash.update(chunk);
      }
    ).catch(() => {
      throw new Error(`“${item.name}” is damaged and could not be verified.`);
    });
    if (hash.digest("hex") !== item.sha256) {
      throw new Error(`“${item.name}” is damaged and could not be verified.`);
    }
  }

  private setUnlockedKey(key: Buffer): void {
    this.lock();
    this.key = Buffer.from(key);
    key.fill(0);
    this.refreshAutoLock();
  }

  private requireKey(): Buffer {
    if (!this.isUnlocked() || !this.key) throw new Error("Unlock the vault first.");
    this.refreshAutoLock();
    return this.key;
  }

  private refreshAutoLock(): void {
    const minutes = this.store.getSettings().vaultAutoLockMinutes;
    this.unlockedUntil = Date.now() + minutes * 60_000;
  }
}

async function openContainer(
  filePath: string,
  item: Pick<VaultItem, "id" | "name" | "size">,
  key: Buffer
): Promise<{ decipher: crypto.DecipherGCM; end: number }> {
  const info = await stat(filePath);
  if (info.size < HEADER_SIZE + TAG_SIZE) throw new Error("Vault item is incomplete.");
  const handle = await open(filePath, "r");
  const header = Buffer.alloc(HEADER_SIZE);
  const tag = Buffer.alloc(TAG_SIZE);
  try {
    await handle.read(header, 0, HEADER_SIZE, 0);
    await handle.read(tag, 0, TAG_SIZE, info.size - TAG_SIZE);
  } finally {
    await handle.close();
  }
  if (!header.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error("Vault item has an unknown format.");
  }
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, header.subarray(MAGIC.length));
  decipher.setAAD(Buffer.from(`${item.id}:${item.name}:${item.size}`, "utf8"));
  decipher.setAuthTag(tag);
  return { decipher, end: info.size - TAG_SIZE - 1 };
}
