import path from "node:path";
import { createWriteStream } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import { ZipArchive } from "archiver";
import { ensureDirectory, sanitizeFileName, uniqueFilePath } from "./file-utils.js";

/** Collects regular files without following symbolic links out of the folder. */
async function collectFiles(root: string): Promise<Array<{ source: string; name: string }>> {
  const files: Array<{ source: string; name: string }> = [];
  const pending = [root];
  while (pending.length) {
    const directory = pending.pop()!;
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const source = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) pending.push(source);
      else if (entry.isFile()) {
        files.push({ source, name: path.relative(root, source).split(path.sep).join("/") });
      }
    }
  }
  return files;
}

/** Zips a folder so it can be shared as one file. An unreadable file fails the whole archive. */
export async function zipFolder(folder: string, outputDirectory: string): Promise<string> {
  const files = await collectFiles(folder);
  if (!files.length) throw new Error("That folder has no files to share.");
  await ensureDirectory(outputDirectory);
  const name = sanitizeFileName(path.basename(path.resolve(folder)) || "Folder");
  const destination = await uniqueFilePath(path.join(outputDirectory, `${name}.zip`));
  const output = createWriteStream(destination, { flags: "wx" });
  const archive = new ZipArchive({ zlib: { level: 6 } });
  try {
    await new Promise<void>((resolve, reject) => {
      output.once("close", () => resolve());
      output.once("error", reject);
      archive.once("error", reject);
      archive.once("warning", reject);
      archive.pipe(output);
      for (const file of files) archive.file(file.source, { name: `${name}/${file.name}` });
      archive.finalize().catch(reject);
    });
  } catch (error) {
    output.destroy();
    await rm(destination, { force: true }).catch(() => undefined);
    throw error;
  }
  return destination;
}

/** Deletes archives this app made earlier that are no longer on the share list. */
export async function removeUnusedFolderArchives(
  outputDirectory: string,
  sharedPaths: string[]
): Promise<void> {
  const inUse = new Set(sharedPaths.map((entry) => path.resolve(entry).toLowerCase()));
  for (const name of await readdir(outputDirectory).catch(() => [])) {
    const candidate = path.resolve(outputDirectory, name);
    if (name.endsWith(".zip") && !inUse.has(candidate.toLowerCase())) {
      await rm(candidate, { force: true }).catch(() => undefined);
    }
  }
}
