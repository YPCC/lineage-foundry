import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { SkillLoader } from "./types";

/** Repo `skills/`, resolved from this file so `npm test -w` does not depend on the shell cwd. */
function repoSkillsDir(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "../../../skills");
}

/**
 * Loads SKILL.md files from the skills/ directory.
 * Parses simple YAML frontmatter and returns the instruction body.
 */
export class FileSkillLoader implements SkillLoader {
  constructor(private skillsRoot = repoSkillsDir()) {}

  async load(name: string): Promise<{ instructions: string; metadata: Record<string, unknown> }> {
    const path = join(this.skillsRoot, name, "SKILL.md");
    const raw = await readFile(path, "utf8");
    const { metadata, body } = parseFrontmatter(raw);
    return { instructions: body.trim(), metadata };
  }
}

function parseFrontmatter(raw: string): { metadata: Record<string, unknown>; body: string } {
  if (!raw.startsWith("---")) return { metadata: {}, body: raw };
  const end = raw.indexOf("\n---", 3);
  if (end === -1) return { metadata: {}, body: raw };
  const yaml = raw.slice(4, end).trim();
  const body = raw.slice(end + 4);
  const metadata: Record<string, unknown> = {};
  for (const line of yaml.split("\n")) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 1).trim();
    metadata[key] = value;
  }
  return { metadata, body };
}
