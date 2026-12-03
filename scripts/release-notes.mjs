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
const bilingual = /^### English\n\s*([-*] \S[\s\S]*?)\n### 中文\n\s*([-*] \S[\s\S]*)$/.exec(body);
if (!bilingual) {
  throw new Error("Write release notes in English and Chinese before preparing the version.");
}

if (prepare || checkPending) {
  const [, english, chinese] = bilingual;
  const repository = "https://github.com/Honahec/s3-signer";
  const releaseUrl = `${repository}/releases/tag/${tag}`;
  const changelogUrl = `${repository}/blob/${tag}/CHANGELOG.md#${tag.replaceAll(".", "")}`;
  const releaseInfo = /^<!-- release-info:start -->\r?\n[\s\S]*?^<!-- release-info:end -->$/m;
  const readmes = [
    { path: "README.md", versionLabel: "Version", changelogLabel: "Changelog", summary: `Changes in ${tag}`, notes: english },
    { path: "README.zh.md", versionLabel: "版本", changelogLabel: "更新日志", summary: `${tag} 更新内容`, notes: chinese },
  ];
  const updates = readmes.map(({ path, versionLabel, changelogLabel, summary, notes }) => {
    const original = readFileSync(path, "utf8");
    if (!releaseInfo.test(original)) {
      throw new Error("Missing release section in " + path);
    }
    const replacement = [
      "<!-- release-info:start -->",
      `[${versionLabel} ${tag}](${releaseUrl}) · [${changelogLabel}](${changelogUrl})`,
      "",
      "<details>",
      `<summary>${summary}</summary>`,
      "",
      notes.trim(),
      "",
      "</details>",
      "<!-- release-info:end -->",
    ].join("\n");
    return { path, content: original.replace(releaseInfo, () => replacement) };
  });

  if (prepare) {
    if (sections.some((s) => s.startsWith("## " + tag + "\n"))) throw new Error("Duplicate tag in changelog");
    for (const { path, content } of updates) {
      writeFileSync(path, content);
    }
    sections[sections.indexOf(entries[0])] = `## Unreleased\n\n## ${tag}\n\n${body}\n\n`;
    writeFileSync("CHANGELOG.md", sections.join("").trimEnd() + "\n");
    execFileSync("git", ["add", "--", "CHANGELOG.md", ...updates.map(({ path }) => path)]);
  }
} else {
  if (process.argv[2] && process.argv[2] !== tag) throw new Error("Tag and package version differ");
  process.stdout.write(body + "\n");
}
