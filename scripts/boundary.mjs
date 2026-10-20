import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../apps/workbench/src/", import.meta.url));
function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const hits = [];
for (const path of files(root)) {
  const text = readFileSync(path, "utf8");
  if (text.includes("@lineage-foundry/engine") || text.includes("parseBigQueryScript")) hits.push(path);
}
if (hits.length) {
  console.error("Workbench imported the engine or the parser:", hits.join("\n"));
  process.exit(1);
}
console.log("workbench boundary holds");
