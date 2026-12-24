import path from "node:path";
import { mkdtemp, readFile, realpath, rename as fsRename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import {
  isPathInside,
  moveFileAcrossVolumes,
  resolveDestinationPath,
  sanitizeFileName,
  sanitizeRelativeDirectory,
  uniqueFilePath
} from "./file-utils.js";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, {
    recursive: true,
    force: true
  })));
});

describe("file path safety", () => {
  it("removes traversal and Windows-reserved characters", () => {
    expect(sanitizeFileName("../../CON.txt")).toBe("_CON.txt");
    expect(sanitizeFileName('beat<final>:"?.wav')).toBe("beat_final____.wav");
    expect(sanitizeRelativeDirectory("../../Sessions/../Beats")).toBe(
      path.join("Sessions", "Beats")
    );
  });

  it("recognizes paths inside the selected destination", () => {
    expect(isPathInside("/downloads/PocketDock", "/downloads/PocketDock/Photos/a.heic")).toBe(true);
    expect(isPathInside("/downloads/PocketDock", "/downloads/private/a.heic")).toBe(false);
  });

  it("keeps both files without overwriting the original", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "pocketdock-paths-"));
    temporaryDirectories.push(root);
    const original = path.join(root, "Beat.wav");
    await writeFile(original, "original");

    expect(await uniqueFilePath(original)).toBe(path.join(root, "Beat (2).wav"));
    const canonicalRoot = await realpath(root);
    const resolved = await resolveDestinationPath(root, "Beat.wav", "", "rename");
    expect(resolved).toEqual({
      finalPath: path.join(canonicalRoot, "Beat (2).wav"),
      skipped: false
    });
  });

  it("falls back to copy-then-rename when rename throws EXDEV across volumes", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "pocketdock-exdev-"));
    temporaryDirectories.push(root);
    const source = path.join(root, "staged.bin");
    const destination = path.join(root, "final.bin");
    await writeFile(source, "cross-drive-payload");

    let renameCalls = 0;
    await moveFileAcrossVolumes(source, destination, {
      rename: async (from, to) => {
        renameCalls += 1;
        if (renameCalls === 1) {
          const err = Object.assign(new Error("EXDEV: cross-device link not permitted"), {
            code: "EXDEV"
          });
          throw err;
        }
        return fsRename(from, to);
      }
    });

    expect(renameCalls).toBe(2);
    expect(await readFile(destination, "utf8")).toBe("cross-drive-payload");
    await expect(readFile(source)).rejects.toThrow();
  });

  it("cleans up the temp file and preserves the source if cross-volume copy fails", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "pocketdock-exdev-fail-"));
    temporaryDirectories.push(root);
    const source = path.join(root, "staged.bin");
    const destination = path.join(root, "final.bin");
    await writeFile(source, "keep-me");

    await expect(
      moveFileAcrossVolumes(source, destination, {
        rename: async () => {
          throw Object.assign(new Error("EXDEV"), { code: "EXDEV" });
        },
        copyFile: async () => {
          throw new Error("ENOSPC: no space left on device");
        }
      })
    ).rejects.toThrow("ENOSPC");

    expect(await readFile(source, "utf8")).toBe("keep-me");
    await expect(readFile(destination)).rejects.toThrow();
  });
});
