import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, open, rename, rm, stat, utimes } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { AppleDeviceError, AppleMediaReader, listAppleUsbDevices } from "./apple-device-link.js";
import type { AppleFileInfo } from "./apple-device-link.js";
import { sanitizeFileName } from "./file-utils.js";
import type { UsbImportResult, UsbMusicPlaylist } from "./types.js";

const LIBRARY_PATH = "/iTunes_Control/iTunes/MediaLibrary.sqlitedb";
export const ALL_SONGS_ID = "all";
const AUDIO_EXTENSIONS = new Set([
  ".mp3", ".m4a", ".aac", ".wav", ".aif", ".aiff", ".flac", ".alac", ".caf"
]);

export interface PhoneMediaReader {
  info(file: string): Promise<AppleFileInfo>;
  read(file: string): AsyncIterable<Buffer>;
  close(): void;
}

interface PhoneTrack {
  id: string;
  title: string;
  artist: string;
  devicePath: string;
  extension: string;
}

interface PhonePlaylist {
  id: string;
  name: string;
  tracks: PhoneTrack[];
}

async function openConnectedPhone(): Promise<PhoneMediaReader> {
  const [device, ...others] = await listAppleUsbDevices();
  if (!device) {
    throw new AppleDeviceError("no-device", "Connect your iPhone by USB, unlock it, and tap Trust.");
  }
  if (others.length) {
    throw new AppleDeviceError("many-devices", "Connect only one iPhone at a time to copy music.");
  }
  return AppleMediaReader.open(device);
}

/** Reads the songs that are really stored on the phone; streamed and protected ones are left out. */
export function readPhonePlaylists(databasePath: string): PhonePlaylist[] {
  const database = new DatabaseSync(databasePath);
  try {
    const tracks = new Map<string, PhoneTrack>();
    const rows = database.prepare(`
      SELECT CAST(item.item_pid AS TEXT) AS id, item_extra.title AS title,
             item_artist.item_artist AS artist, base_location.path AS folder,
             item_extra.location AS location
      FROM item
      JOIN item_extra ON item_extra.item_pid = item.item_pid
      JOIN base_location ON base_location.base_location_id = item.base_location_id
      LEFT JOIN item_artist ON item_artist.item_artist_pid = item.item_artist_pid
      LEFT JOIN item_store ON item_store.item_pid = item.item_pid
      WHERE base_location.path LIKE 'iTunes_Control/Music/%'
        AND item_extra.location <> ''
        AND COALESCE(item_store.is_protected, 0) = 0
      ORDER BY item_extra.title COLLATE NOCASE, item.item_pid
    `).all() as Array<Record<string, string | null>>;
    for (const row of rows) {
      const extension = path.posix.extname(row.location ?? "").toLowerCase();
      if (!AUDIO_EXTENSIONS.has(extension)) continue;
      tracks.set(row.id!, {
        id: row.id!,
        title: row.title?.trim() || "Untitled",
        artist: row.artist?.trim() ?? "",
        devicePath: `/${row.folder}/${row.location}`,
        extension
      });
    }
    const members = database.prepare(`
      SELECT CAST(container.container_pid AS TEXT) AS id, container.name AS name,
             CAST(container_item.item_pid AS TEXT) AS track
      FROM container
      JOIN container_item ON container_item.container_pid = container.container_pid
      WHERE container.distinguished_kind = 0 AND COALESCE(container.is_hidden, 0) = 0
      ORDER BY container.name COLLATE NOCASE, container.container_pid, container_item.position
    `).all() as Array<Record<string, string | null>>;
    const playlists = new Map<string, PhonePlaylist>();
    for (const member of members) {
      const track = tracks.get(member.track!);
      if (!track) continue;
      const playlist = playlists.get(member.id!) ??
        { id: member.id!, name: member.name?.trim() || "Untitled playlist", tracks: [] };
      playlists.set(playlist.id, playlist);
      if (!playlist.tracks.includes(track)) playlist.tracks.push(track);
    }
    return [
      ...[...playlists.values()].sort((left, right) => right.tracks.length - left.tracks.length),
      { id: ALL_SONGS_ID, name: "All songs", tracks: [...tracks.values()] }
    ];
  } finally {
    database.close();
  }
}

/** Copies music already stored on a connected iPhone. It never writes to the phone. */
export class UsbMusicService {
  private busy = false;

  constructor(
    private readonly workDirectory: string,
    private readonly openPhone: () => Promise<PhoneMediaReader> = openConnectedPhone
  ) {}

  async listPlaylists(): Promise<UsbMusicPlaylist[]> {
    return this.withPhone(async (phone) =>
      (await this.loadPlaylists(phone)).map(({ id, name, tracks }) => ({
        id,
        name,
        trackCount: tracks.length
      }))
    );
  }

  async importPlaylist(playlistId: string, destinationRoot: string): Promise<UsbImportResult> {
    return this.withPhone(async (phone) => {
      const playlist = (await this.loadPlaylists(phone)).find((entry) => entry.id === playlistId);
      if (!playlist) throw new Error("That playlist is no longer on the iPhone. Scan its music again.");
      const destination = path.join(destinationRoot, safeName(playlist.name));
      await mkdir(destination, { recursive: true });
      const result: UsbImportResult = {
        imported: 0, skipped: 0, failed: 0, bytes: 0, destination, failures: []
      };
      const claimed = new Set<string>();
      for (const track of playlist.tracks) {
        try {
          const info = await phone.info(track.devicePath);
          const target = await chooseTarget(destination, track, info.size, claimed);
          if (target.exists) {
            result.skipped += 1;
            continue;
          }
          await copyTrack(phone, track, info, target.path);
          result.imported += 1;
          result.bytes += info.size;
        } catch (error) {
          // Losing the phone or running out of space would fail every remaining song too.
          if (isFatal(error)) {
            if (!result.imported) throw error;
            const remaining = playlist.tracks.length - result.imported - result.skipped - result.failed;
            result.failed += remaining;
            result.failures.unshift(`${errorMessage(error)} ${remaining} songs were not copied.`);
            break;
          }
          result.failed += 1;
          if (result.failures.length < 20) result.failures.push(`${track.title}: ${errorMessage(error)}`);
        }
      }
      return result;
    });
  }

  private async withPhone<Result>(action: (phone: PhoneMediaReader) => Promise<Result>): Promise<Result> {
    if (this.busy) throw new Error("PocketDock is already reading music from this iPhone.");
    this.busy = true;
    let phone: PhoneMediaReader | null = null;
    try {
      phone = await this.openPhone();
      return await action(phone);
    } finally {
      phone?.close();
      this.busy = false;
    }
  }

  /** Works on a temporary copy of the phone's music index and removes it afterwards. */
  private async loadPlaylists(phone: PhoneMediaReader): Promise<PhonePlaylist[]> {
    await mkdir(this.workDirectory, { recursive: true });
    const directory = await mkdtemp(path.join(this.workDirectory, "phone-music-"));
    try {
      const databasePath = path.join(directory, "library.db");
      await writeFrom(phone.read(LIBRARY_PATH), databasePath);
      try {
        await writeFrom(phone.read(`${LIBRARY_PATH}-wal`), `${databasePath}-wal`);
      } catch (error) {
        if (!(error instanceof AppleDeviceError) || error.code !== "not-found") throw error;
        await rm(`${databasePath}-wal`, { force: true });
      }
      return readPhonePlaylists(databasePath);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}

/** Slashes in a title are part of the name, not a folder. */
function safeName(name: string): string {
  return sanitizeFileName(name.replace(/[\\/]/g, "_"));
}

/** Reuses an identical earlier copy and never replaces a different file with the same name. */
async function chooseTarget(
  destination: string,
  track: PhoneTrack,
  size: number,
  claimed: Set<string>
): Promise<{ path: string; exists: boolean }> {
  for (let copy = 1; ; copy += 1) {
    const suffix = copy === 1 ? "" : ` (${copy})`;
    // The extension is appended last: a title may contain dots.
    const name = safeName(`${track.title.slice(0, 150)}${suffix}${track.extension}`);
    const key = name.toLocaleLowerCase("en-US");
    if (claimed.has(key)) continue;
    const target = path.join(destination, name);
    const existing = await stat(target).catch(() => null);
    if (existing && existing.size !== size) continue;
    claimed.add(key);
    return { path: target, exists: Boolean(existing) };
  }
}

async function copyTrack(
  phone: PhoneMediaReader,
  track: PhoneTrack,
  info: AppleFileInfo,
  target: string
): Promise<void> {
  const partial = path.join(path.dirname(target), `.${randomUUID()}.partial`);
  try {
    const written = await writeFrom(phone.read(track.devicePath), partial);
    if (!written || written !== info.size) throw new Error("The copy was incomplete.");
    if (info.modifiedAt) await utimes(partial, info.modifiedAt, info.modifiedAt);
    await rename(partial, target);
  } finally {
    await rm(partial, { force: true });
  }
}

async function writeFrom(source: AsyncIterable<Buffer>, target: string): Promise<number> {
  const file = await open(target, "wx");
  let written = 0;
  try {
    for await (const chunk of source) {
      await file.writeFile(chunk);
      written += chunk.length;
    }
  } finally {
    await file.close();
  }
  return written;
}

function isFatal(error: unknown): boolean {
  if (error instanceof AppleDeviceError) {
    return ["disconnected", "timeout", "protocol"].includes(error.code);
  }
  const code = (error as NodeJS.ErrnoException | null)?.code ?? "";
  return ["ENOSPC", "ECONNRESET", "EPIPE", "ERR_STREAM_DESTROYED"].includes(code);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
