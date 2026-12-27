import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { readArtworkInventory } from "../apps/web/lib/artwork-inventory.ts";
import { artworkEntries } from "../apps/web/lib/artwork.ts";

const { values } = parseArgs({ options: { strict: { type: "boolean", default: false } } });
const directory = fileURLToPath(new URL("../apps/web/public/assets/cards/", import.meta.url));
const result = readArtworkInventory(directory);
console.log("Hwatu web exports: apps/web/public/assets/cards/");
for (const entry of artworkEntries) {
  const file = result.manifest[entry.id];
  console.log(`${file ? "OK     " : "MISSING"} ${file ?? entry.filename} — ${entry.name}`);
}
console.log(
  `\nAvailable: ${Object.keys(result.manifest).length}/${result.total} · Missing: ${result.missing.length}`,
);
for (const issue of result.issues) console.error(issue);
if (result.issues.length || (values.strict && result.missing.length)) process.exitCode = 1;
