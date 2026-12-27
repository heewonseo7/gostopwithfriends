import { readdirSync, statSync } from "node:fs";
import type { Dirent } from "node:fs";
import { join } from "node:path";
import { allowedArtworkFiles, artworkEntries } from "./artwork.ts";

export function readArtworkInventory(directory: string) {
  let files: Dirent[] = [];
  try {
    files = readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  const byName = new Map(files.map((file) => [file.name, file]));
  const permitted = new Set(artworkEntries.flatMap((entry) => allowedArtworkFiles(entry.base)));
  const issues: string[] = [];
  for (const file of files) {
    if (file.name.startsWith(".")) continue;
    if (!permitted.has(file.name)) issues.push(`Unexpected export: ${file.name}`);
  }

  const manifest: Record<string, string> = {};
  const missing: string[] = [];
  for (const entry of artworkEntries) {
    const matches = allowedArtworkFiles(entry.base).filter((file) => byName.has(file));
    if (matches.length > 1) {
      issues.push(`Multiple exports for ${entry.id}: ${matches.join(", ")} (keep one)`);
    } else if (matches.length === 1) {
      const filename = matches[0]!;
      if (!byName.get(filename)!.isFile() || statSync(join(directory, filename)).size === 0) {
        issues.push(`Not a nonempty regular file: ${filename}`);
      } else {
        manifest[entry.id] = filename;
        continue;
      }
    }
    missing.push(entry.filename);
  }
  return { manifest, missing, issues: issues.sort(), total: artworkEntries.length };
}
