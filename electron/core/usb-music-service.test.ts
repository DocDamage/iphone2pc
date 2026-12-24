import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppleDeviceError, buildPlist, parsePlist } from "./apple-device-link.js";
import { ALL_SONGS_ID, UsbMusicService, type PhoneMediaReader } from "./usb-music-service.js";

let root: string;
beforeEach(async () => { root = await mkdtemp(path.join(os.tmpdir(), "pd-usb-music-")); });
afterEach(async () => { await rm(root, { recursive: true, force: true }); });

async function phoneLibrary(): Promise<Buffer> {
  const file = path.join(root, "source.db");
  const database = new DatabaseSync(file);
  database.exec(`
    CREATE TABLE item (item_pid INTEGER PRIMARY KEY, item_artist_pid INTEGER, base_location_id INTEGER);
    CREATE TABLE item_extra (item_pid INTEGER, title TEXT, location TEXT);
    CREATE TABLE item_artist (item_artist_pid INTEGER, item_artist TEXT);
    CREATE TABLE item_store (item_pid INTEGER, is_protected INTEGER);
    CREATE TABLE base_location (base_location_id INTEGER, path TEXT);
    CREATE TABLE container (container_pid INTEGER, name TEXT, distinguished_kind INTEGER, is_hidden INTEGER);
    CREATE TABLE container_item (container_pid INTEGER, item_pid INTEGER, position INTEGER);
    INSERT INTO base_location VALUES (0,''),(1,'iTunes_Control/Music/F00'),(2,'Music/Cache');
    INSERT INTO item VALUES (9007199254740993,0,1),(2,0,1),(3,0,1),(4,0,2),(5,0,1);
    INSERT INTO item_extra VALUES (9007199254740993,'gold: rush','AAAA.mp3'),(2,'Gold  rush','BBBB.mp3'),
      (3,'Locked','CCCC.mp3'),(4,'Stream','DDDD.mp3'),(5,'Movie','EEEE.mov');
    INSERT INTO item_store VALUES (3,1);
    INSERT INTO container VALUES (-7,'My Beats',0,0),(8,'History',5,0);
    INSERT INTO container_item VALUES (-7,9007199254740993,0),(-7,3,1),(-7,4,2),(-7,5,3),(8,2,0);
  `);
  database.close();
  return readFile(file);
}

function fakePhone(files: Record<string, Buffer>, shorten = ""): () => Promise<PhoneMediaReader> {
  const get = (file: string) => {
    const data = files[file];
    if (!data) throw new AppleDeviceError("not-found", "missing");
    return data;
  };
  return async () => ({
    info: async (file) => ({ size: get(file).length, isDirectory: false, modifiedAt: null }),
    async *read(file) {
      const data = get(file);
      yield file === shorten ? data.subarray(1) : data;
    },
    close: () => undefined
  });
}

const FIRST = "/iTunes_Control/Music/F00/AAAA.mp3";
const SECOND = "/iTunes_Control/Music/F00/BBBB.mp3";

describe("USB music import", () => {
  it("lists only songs stored on the phone and copies them under their real titles", async () => {
    const service = new UsbMusicService(path.join(root, "work"), fakePhone({
      "/iTunes_Control/iTunes/MediaLibrary.sqlitedb": await phoneLibrary(),
      [FIRST]: Buffer.from("first song"),
      [SECOND]: Buffer.from("second")
    }));
    const playlists = await service.listPlaylists();
    expect(playlists).toEqual([
      { id: "-7", name: "My Beats", trackCount: 1 },
      { id: ALL_SONGS_ID, name: "All songs", trackCount: 2 }
    ]);
    const out = path.join(root, "out");
    const result = await service.importPlaylist("-7", out);
    expect(result).toMatchObject({ imported: 1, skipped: 0, failed: 0, bytes: 10 });
    const [name] = await readdir(result.destination);
    expect(await readFile(path.join(result.destination, name!), "utf8")).toBe("first song");
    expect(await service.importPlaylist("-7", out)).toMatchObject({ imported: 0, skipped: 1 });
    expect(await readdir(path.join(root, "work"))).toEqual([]);
  });

  it("keeps an existing different file that has the same name", async () => {
    const service = new UsbMusicService(path.join(root, "work"), fakePhone({
      "/iTunes_Control/iTunes/MediaLibrary.sqlitedb": await phoneLibrary(),
      [FIRST]: Buffer.from("first song")
    }));
    const first = await service.importPlaylist("-7", root);
    const [name] = await readdir(first.destination);
    await writeFile(path.join(first.destination, name!), "mine");
    await service.importPlaylist("-7", root);
    expect(await readFile(path.join(first.destination, name!), "utf8")).toBe("mine");
    expect(await readdir(first.destination)).toHaveLength(2);
  });

  it("reports a short copy as failed and leaves nothing behind", async () => {
    const service = new UsbMusicService(path.join(root, "work"), fakePhone({
      "/iTunes_Control/iTunes/MediaLibrary.sqlitedb": await phoneLibrary(),
      [FIRST]: Buffer.from("first song")
    }, FIRST));
    const result = await service.importPlaylist("-7", root);
    expect(result).toMatchObject({ imported: 0, failed: 1 });
    expect(await readdir(result.destination)).toEqual([]);
  });
});

describe("property lists", () => {
  it("round-trips values and reads nested replies", () => {
    expect(parsePlist(buildPlist({ Name: "a & <b>", Port: 7, Ready: true })))
      .toEqual({ Name: "a & <b>", Port: 7, Ready: true });
    expect(parsePlist(`<?xml version="1.0"?><plist version="1.0"><dict><key>List</key><array>
      <dict><key>Data</key><data>
      aGk=</data><key>Empty</key><string></string><key>None</key><array/></dict></array></dict></plist>`))
      .toEqual({ List: [{ Data: Buffer.from("hi"), Empty: "", None: [] }] });
  });
});
