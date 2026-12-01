import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const tag = "v" + version;
const sections = readFileSync("CHANGELOG.md", "utf8").split(/(?=^## )/m);
const prepare = process.argv[2] === "--prepare";
const checkPending = process.argv[2] === "--check-pending";
const heading = prepare || checkPending ? "## Unreleased" : "## " + tag;
const entries = sections.filter((s) => s.split("\n")[0] === heading);
if (entries.length !== 1) throw new Error("Expected one changelog section for " + heading);
const body = entries[0].slice(heading.length).trim();
if (!/^### English\n\s*[-*] \S[\s\S]*\n### 中文\n\s*[-*] \S/.test(body)) {
  throw new Error("Write release notes in English and Chinese before preparing the version.");
}
if (prepare) {
  if (sections.some((s) => s.startsWith("## " + tag + "\n"))) throw new Error("Duplicate tag in changelog");
  sections[sections.indexOf(entries[0])] = `## Unreleased\n\n## ${tag}\n\n${body}\n\n`;
  writeFileSync("CHANGELOG.md", sections.join("").trimEnd() + "\n");
  execFileSync("git", ["add", "--", "CHANGELOG.md"]);
} else if (!checkPending) {
  if (process.argv[2] && process.argv[2] !== tag) throw new Error("Tag and package version differ");
  process.stdout.write(body + "\n");
}
