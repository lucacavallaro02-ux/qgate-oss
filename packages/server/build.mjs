// Compiles the package to plain JS for npm (Node does not strip types inside node_modules) and
// bundles @qgate/protocol into dist/protocol, so the published package depends only on @noble/*.
// Run: npm run build -w packages/server
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, "dist");
rmSync(dist, { recursive: true, force: true });
execFileSync(
  process.execPath,
  [join(root, "../../node_modules/typescript/bin/tsc"), "-p", join(root, "tsconfig.build.json")],
  {
    stdio: "inherit",
  },
);
const protocolIndex = join(dist, "protocol/src/index.js");
const walk = (d) =>
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths inside this package's dist/
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths inside this package's dist/
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
for (const file of walk(dist)) {
  if (!/\.(js|d\.ts)$/.test(file)) continue;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths inside this package's dist/
  const text = readFileSync(file, "utf8");
  let rel = relative(dirname(file), protocolIndex);
  if (!rel.startsWith(".")) rel = `./${rel}`;
  const out = text.replaceAll(
    'from "@qgate/protocol"',
    `from "${file.endsWith(".d.ts") ? rel.replace(/\.js$/, ".js") : rel}"`,
  );
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths inside this package's dist/
  if (out !== text) writeFileSync(file, out);
}
chmodSync(join(dist, "server/bin/qgate.js"), 0o755);
process.stdout.write("qgate: built dist/\n");

// npm packs only files inside the package folder: copy the repository's LICENSE and NOTICE in.
for (const f of ["LICENSE", "NOTICE"])
  copyFileSync(new URL(`../../${f}`, import.meta.url), new URL(`./${f}`, import.meta.url));
