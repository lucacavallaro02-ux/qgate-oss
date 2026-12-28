// Builds the two browser files shipped in the qgate package (packages/server/browser/):
//   qgate.js         = core + memory + qgate.src.js, wrapped so the only global is window.qgate
//   qgate-worker.js  = core + memory + worker.src.js
// Deterministic (no timestamps, no paths, no source maps) so release SRI hashes are reproducible.
// Run: node packages/widget/build.mjs        Check only: node packages/widget/build.mjs --check
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import prettier from "prettier";

const src = new URL("./src/", import.meta.url);
const out = new URL("../server/browser/", import.meta.url);
// eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed path in this repo
const pkg = JSON.parse(readFileSync(new URL("../server/package.json", import.meta.url), "utf8"));
const read = (f) =>
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed file names next to this script
  readFileSync(new URL(f, src), "utf8")
    .split("\n")
    // Lint directives for the separate source files; meaningless once concatenated.
    .filter(
      (l) =>
        !/^\s*(\/\* global qgateCore[^*]*|\/\/ eslint-disable-next-line @typescript-eslint\/no-unused-vars)/.test(l),
    )
    .join("\n")
    .trimEnd();
const header = (name) =>
  `/*! qGATE ${name} ${pkg.version} | Apache-2.0 | https://github.com/lucacavallaro02-ux/qgate-oss */\n`;
const wrap = (body) => `(function () {\n"use strict";\n${body}\n})();\n`;

// Formatted with the repo's pinned prettier, so the committed files pass format:check unchanged.
const fmt = async (code) =>
  prettier.format(code, { ...(await prettier.resolveConfig(new URL("qgate.js", out).pathname)), parser: "babel" });
const files = {
  "qgate.js": await fmt(header("qgate.js") + wrap(`${read("core.js")}\n${read("memory.js")}\n${read("qgate.src.js")}`)),
  "qgate-worker.js": await fmt(
    header("qgate-worker.js") + wrap(`${read("core.js")}\n${read("memory.js")}\n${read("worker.src.js")}`),
  ),
};

const check = process.argv.includes("--check");
let stale = false;
for (const [name, code] of Object.entries(files)) {
  const target = new URL(name, out);
  const sri = `sha384-${createHash("sha384").update(code).digest("base64")}`;
  if (check) {
    let current = "";
    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed output path
      current = readFileSync(target, "utf8");
    } catch {
      // missing output: reported as stale below
    }
    if (current !== code) stale = true;
  } else {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed output path
    writeFileSync(target, code);
  }
  process.stdout.write(`${name}: ${code.length} B, ${gzipSync(code, { level: 9 }).length} B gzip, ${sri}\n`);
}
if (stale) {
  process.stderr.write("browser files are stale: run node packages/widget/build.mjs\n");
  process.exit(1);
}
