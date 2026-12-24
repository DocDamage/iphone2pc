import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BackupService } from "./backup-service.js";
import { removeUnusedFolderArchives, zipFolder } from "./folder-share.js";
import type { SecretProtector } from "./secret-protector.js";
import { StateStore } from "./store.js";
import type { ClipboardEntry } from "./types.js";
import { VaultService } from "./vault-service.js";
import { WatchFolderService } from "./watch-folder-service.js";

const cleanup: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const action of cleanup.splice(0).reverse()) await action();
});

async function temporaryRoot(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "pocketdock-storage-"));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  return root;
}

async function openStore(directory: string, protector?: SecretProtector): Promise<StateStore> {
  const store = new StateStore(directory, protector);
  await store.load();
  cleanup.push(() => store.close());
  return store;
}

function testProtector(secret: string): SecretProtector {
  const key = crypto.createHash("sha256").update(secret).digest();
  return {
    encrypt(plaintext) {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
      const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
    },
    decrypt(ciphertext) {
      const bytes = Buffer.from(ciphertext, "base64");
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
      decipher.setAuthTag(bytes.subarray(12, 28));
      return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
    }
  };
}

function clip(id: string, minutesAgo: number, extra: Partial<ClipboardEntry> = {}): ClipboardEntry {
  return {
    id,
    kind: "text",
    content: `content of ${id}`,
    sourceDevice: "This PC",
    createdAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
    ...extra
  };
}

describe("stored secrets", () => {
  it("encrypts secrets from an earlier version and erases the plain-text copies", async () => {
    const root = await temporaryRoot();
    const legacy = new StateStore(root);
    await legacy.load();
    const deviceKey = legacy.createDeviceTransferKey("phone-1");
    const pairing = legacy.getPairingSecret();
    const remote = legacy.getRemoteIdentity();
    await legacy.addClipboardEntry(clip("private-note", 1, { pinned: true }));
    legacy.close();
    const downgrade = new DatabaseSync(path.join(root, "pocketdock.db"));
    downgrade.exec("PRAGMA user_version = 7");
    downgrade.close();

    const upgraded = new StateStore(root, testProtector("windows-user"));
    await upgraded.load();
    expect(upgraded.getDeviceTransferKey("phone-1")).toBe(deviceKey);
    expect(upgraded.getPairingSecret()).toBe(pairing);
    expect(upgraded.getRemoteIdentity()).toEqual(remote);
    expect(upgraded.getClipboardEntries()[0].content).toBe("content of private-note");
    upgraded.close();

    const files = await readdir(root);
    expect(files).toContain("pocketdock.pre-v2.5.db");
    for (const name of files) {
      const bytes = await readFile(path.join(root, name));
      for (const secret of [deviceKey, pairing, remote.secret, "content of private-note"]) {
        expect(bytes.includes(secret), `${name} contains a secret`).toBe(false);
      }
    }
  });

  it("asks for pairing again when the database moves to another Windows account", async () => {
    const root = await temporaryRoot();
    const first = new StateStore(root, testProtector("first-user"));
    await first.load();
    first.createDeviceTransferKey("phone-1");
    const pairing = first.getPairingSecret();
    first.close();
    const second = await openStore(root, testProtector("second-user"));
    expect(second.getDeviceTransferKey("phone-1")).toBeNull();
    expect(second.getPairingSecret()).not.toBe(pairing);
  });
});

describe("clipboard retention", () => {
  it("keeps pinned entries beyond the limit and deletes expired ones from disk", async () => {
    const root = await temporaryRoot();
    const store = await openStore(root);
    await store.addClipboardEntry(clip("pinned", 5_000, { pinned: true }));
    for (let index = 0; index < 105; index += 1) {
      await store.addClipboardEntry(clip(`entry-${index}`, 200 - index));
    }
    await store.addClipboardEntry(
      clip("expired", 1, { expiresAt: new Date(Date.now() - 1_000).toISOString() })
    );
    const entries = store.getClipboardEntries();
    expect(entries).toHaveLength(101);
    expect(entries[0].id).toBe("pinned");
    const raw = new DatabaseSync(path.join(root, "pocketdock.db"), { readOnly: true });
    const rows = raw.prepare("SELECT id FROM clipboard_entries").all() as Array<{ id: string }>;
    raw.close();
    expect(rows).toHaveLength(101);
    expect(rows.some((row) => row.id === "expired")).toBe(false);
  });
});

describe("restore points", () => {
  it("reuses unchanged files, notices changes, and restores from a chosen drive", async () => {
    const root = await temporaryRoot();
    const store = await openStore(path.join(root, "state"));
    const source = path.join(root, "song.wav");
    await writeFile(source, "version one");
    await store.updateSettings({ destinationDirectory: path.join(root, "incoming") });
    await store.upsertTransfer({
      id: "song",
      direction: "iphone-to-pc",
      fileName: "song.wav",
      size: 11,
      mimeType: "audio/wav",
      status: "completed",
      sourceDevice: "iPhone",
      createdAt: new Date().toISOString(),
      savedPath: source
    });
    const service = new BackupService(store, root, () => true);
    const first = await service.create("manual");
    const second = await service.create("manual");
    expect(second.uniqueBytes).toBe(0);
    expect(second.entries).toEqual(first.entries);

    await writeFile(source, "version two");
    await utimes(source, new Date(), new Date(Date.now() + 5_000));
    const third = await service.create("manual");
    expect(third.entries[0].objectKey).not.toBe(first.entries[0].objectKey);

    const drive = path.join(root, "other-drive");
    await mkdir(drive);
    await store.updateSettings({ backupDirectory: drive });
    const moved = await service.create("manual");
    expect(moved.location).toBe(drive);
    expect(moved.uniqueBytes).toBe(11);
    for (const [snapshot, text] of [[first, "version one"], [moved, "version two"]] as const) {
      const restored = await service.restore(snapshot.id);
      expect(await readFile(path.join(restored, "song.wav"), "utf8")).toBe(text);
    }
    await rm(drive, { recursive: true });
    await expect(service.restore(moved.id)).rejects.toThrow(/Reconnect that drive/);
  });
});

describe("vault backup", () => {
  it("restores on a new PC, merges without duplicates, and rejects other vaults", async () => {
    const root = await temporaryRoot();
    const original = path.join(root, "tax-return.txt");
    await writeFile(original, "private numbers");
    const firstStore = await openStore(path.join(root, "first"));
    const first = new VaultService(firstStore, path.join(root, "first-vault"));
    await first.initialize("correct horse battery");
    await first.addFiles([original]);
    const backup = await first.exportBackup(root);
    const manifest = await readFile(path.join(backup, "vault-backup.json"), "utf8");
    expect(manifest).not.toContain("tax-return");
    expect(await first.importBackup(backup)).toBe(0);

    const secondStore = await openStore(path.join(root, "second"));
    const second = new VaultService(secondStore, path.join(root, "second-vault"));
    await expect(second.importBackup(backup, "the wrong passphrase")).rejects.toThrow(/incorrect/);
    expect(secondStore.getVaultMetadata()).toBeNull();
    expect(await second.importBackup(backup, "correct horse battery")).toBe(1);
    const exported = await second.exportItem(secondStore.getVaultItems()[0].id, path.join(root, "out"));
    expect(await readFile(exported, "utf8")).toBe("private numbers");

    const thirdStore = await openStore(path.join(root, "third"));
    const third = new VaultService(thirdStore, path.join(root, "third-vault"));
    await third.initialize("another passphrase");
    await expect(third.importBackup(backup, "correct horse battery")).rejects.toThrow(/different vault/);
  });

  it("does not add a damaged file to the vault", async () => {
    const root = await temporaryRoot();
    const original = path.join(root, "a.txt");
    await writeFile(original, "some private text");
    const store = await openStore(path.join(root, "first"));
    const vault = new VaultService(store, path.join(root, "vault"));
    await vault.initialize("correct horse battery");
    await vault.addFiles([original]);
    const backup = await vault.exportBackup(root);
    const container = path.join(backup, `${store.getVaultItems()[0].id}.pdvault`);
    const bytes = await readFile(container);
    bytes[25] ^= 1;
    await writeFile(container, bytes);
    const otherStore = await openStore(path.join(root, "second"));
    const other = new VaultService(otherStore, path.join(root, "other-vault"));
    await expect(other.importBackup(backup, "correct horse battery")).rejects.toThrow(/damaged/);
    expect(otherStore.getVaultItems()).toEqual([]);
    expect(await readdir(path.join(root, "other-vault"))).toEqual([]);
  });
});

describe("watch folder scans", () => {
  async function watched(settleMs: number) {
    const root = await temporaryRoot();
    const directory = path.join(root, "watched");
    await mkdir(directory);
    const store = await openStore(path.join(root, "state"));
    const processFiles = vi.fn(async (_paths: string[]) => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    const service = new WatchFolderService(store, processFiles, () => true, settleMs);
    const folder = await service.create(directory);
    return { directory, store, processFiles, service, folder };
  }

  it("processes a new file once when scans overlap", async () => {
    const { directory, processFiles, service } = await watched(0);
    await writeFile(path.join(directory, "mix.wav"), "mix");
    await Promise.all([service.scan(), service.scan(), service.scan()]);
    expect(processFiles).toHaveBeenCalledTimes(1);
  });

  it("waits for a file that is still being written", async () => {
    const { directory, processFiles, service } = await watched(120);
    const file = path.join(directory, "mix.wav");
    await writeFile(file, "half");
    const scan = service.scan();
    await new Promise((resolve) => setTimeout(resolve, 50));
    await writeFile(file, "the complete mix");
    await scan;
    expect(processFiles).not.toHaveBeenCalled();
    await service.scan();
    expect(processFiles).toHaveBeenCalledTimes(1);
  });

  it("allows a folder to be removed during a scan", async () => {
    const { directory, store, service, folder } = await watched(0);
    await writeFile(path.join(directory, "mix.wav"), "mix");
    const scan = service.scan();
    await new Promise((resolve) => setTimeout(resolve, 15));
    await service.remove(folder.id);
    await scan;
    expect(store.getWatchFolders()).toEqual([]);
  });
});

describe("folder sharing", () => {
  it("zips nested files and later removes archives that are no longer shared", async () => {
    const root = await temporaryRoot();
    const folder = path.join(root, "Holiday");
    await mkdir(path.join(folder, "day 1"), { recursive: true });
    await writeFile(path.join(folder, "day 1", "note.txt"), "beach");
    const output = path.join(root, "folder-shares");
    const archive = await zipFolder(folder, output);
    expect(path.basename(archive)).toBe("Holiday.zip");
    const bytes = await readFile(archive);
    const name = "Holiday/day 1/note.txt";
    const at = bytes.indexOf(name);
    expect(at).toBe(30);
    const extra = bytes.readUInt16LE(28);
    expect(inflateRawSync(bytes.subarray(at + name.length + extra)).toString()).toBe("beach");

    await removeUnusedFolderArchives(output, [archive]);
    expect(await readdir(output)).toEqual(["Holiday.zip"]);
    await removeUnusedFolderArchives(output, []);
    expect(await readdir(output)).toEqual([]);
    await expect(zipFolder(output, output)).rejects.toThrow(/no files/);
  });
});