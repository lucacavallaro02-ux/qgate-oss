// Copies qgate.js and qgate-worker.js from the qgate package into public/qgate/ (served same-origin).
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
mkdirSync(new URL("../public/qgate/", import.meta.url), { recursive: true });
for (const f of ["qgate.js", "qgate-worker.js"])
  copyFileSync(require.resolve(`qgate/browser/${f}`), new URL(`../public/qgate/${f}`, import.meta.url));
