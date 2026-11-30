import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const documents = [
  "README.md",
  "README.zh-CN.md",
  "CONTRIBUTING.md",
  "docs/BILINGUAL-VALIDATION.md",
  "docs/PROJECT-PATHS.md",
  "docs/PROJECT-IMPORT.md",
  "docs/RESPONSIBILITY-PATHS.md",
  "docs/DECISION-LOCATION.md",
  "docs/WORKSPACE-QUALITY.md",
  "docs/LANGUAGES.md",
  "docs/V19-RELEASE.md",
  "docs/V191-RELEASE.md",
  "docs/SHOWCASE.md",
  "docs/ZIP-TUTOR.md",
  "docs/SCREENING.md",
  "docs/DEMO.md",
  "docs/EXTERNAL-TRIAL.md",
  "docs/PROJECT-UPDATE.md",
  "docs/PRODUCT-ACCEPTANCE.md",
];
let count = 0;
for (const name of documents) {
  const file = new URL(name, root);
  const markdown = readFileSync(file, "utf8");
  for (const [, link] of markdown.matchAll(/\[[^\]\n]+\]\(([^)\s]+)\)/g)) {
    if (/^(?:[a-z][a-z+.-]*:|#)/i.test(link)) continue;
    const target = new URL(link, file);
    assert.ok(target.href.startsWith(root.href) && existsSync(target), `${name}: invalid relative link ${link}`);
    count++;
  }
}
console.log(`Checked ${count} relative links across ${documents.length} reviewer documents.`);
