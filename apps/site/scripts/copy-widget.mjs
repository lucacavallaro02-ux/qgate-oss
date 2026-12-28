#!/usr/bin/env node
// Copies qGATE's browser files, unchanged, from packages/server/browser into public/widget/<version>/,
// so the site serves exactly what the npm package ships (no fork). Run before `next build`.
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const WIDGET_DIR = "2.0.0";
export const FILES = ["qgate.js", "qgate-worker.js"];

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "..", "..", "packages", "server", "browser");
const dest = join(here, "..", "public", "widget", WIDGET_DIR);
mkdirSync(dest, { recursive: true });
for (const f of FILES) {
  copyFileSync(join(src, f), join(dest, f));
  const sri = `sha384-${createHash("sha384")
    .update(readFileSync(join(dest, f)))
    .digest("base64")}`;
  process.stdout.write(`widget/${WIDGET_DIR}/${f} ${sri}\n`);
}
