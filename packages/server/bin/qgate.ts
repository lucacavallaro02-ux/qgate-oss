#!/usr/bin/env node
// qgate CLI: keygen (local keys from the OS CSPRNG) and serve (sidecar for non-Node backends).
import { open, readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { generateSecret, newSigningKeyEntry, parseSigningKeys, publicKeysJson } from "../src/keys.ts";
import { startSidecar } from "../src/sidecar.ts";

const USAGE = `Usage:
  qgate keygen [--tokens] [--out <file>]           new QGATE_SECRET (and ML-DSA-65 keys with --tokens)
  qgate keygen --rotate --from <file> [--out <f>]  new active secret, previous one kept for verification
  qgate serve [--port 8787] [--host 127.0.0.1]     sidecar: /qgate/challenge, /qgate/*.js, POST /verify
`;

function readEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(line.trim());
    if (m?.[1]) out[m[1]] = (m[2] ?? "").replace(/^'(.*)'$/, "$1");
  }
  return out;
}

async function keygen(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      out: { type: "string" },
      tokens: { type: "boolean" },
      rotate: { type: "boolean" },
      from: { type: "string" },
    },
    strict: true,
  });
  const lines: string[] = [];
  if (values.rotate) {
    if (!values.from) throw new Error("--rotate needs --from <file>");
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- path given by the operator on the command line
    const prev = readEnvFile(await readFile(values.from, "utf8"));
    const old = prev.QGATE_SECRET?.split(",")[0];
    if (!old) throw new Error(`${values.from} has no QGATE_SECRET`);
    lines.push(`QGATE_SECRET=${generateSecret()},${old}`);
    if (prev.QGATE_SIGNING_KEYS) {
      const keys = JSON.parse(prev.QGATE_SIGNING_KEYS) as { kid: string; seed: string }[];
      const next = [newSigningKeyEntry(`k${Date.now().toString(36)}`), ...keys.slice(0, 1)];
      lines.push(`QGATE_SIGNING_KEYS='${JSON.stringify(next)}'`);
      lines.push(`QGATE_PUBLIC_KEYS='${publicKeysJson(parseSigningKeys(next))}'`);
    }
  } else {
    lines.push(`QGATE_SECRET=${generateSecret()}`);
    if (values.tokens) {
      const keys = [newSigningKeyEntry(`k${Date.now().toString(36)}`)];
      lines.push(`QGATE_SIGNING_KEYS='${JSON.stringify(keys)}'`);
      lines.push(`QGATE_PUBLIC_KEYS='${publicKeysJson(parseSigningKeys(keys))}'`);
    }
  }
  const text = `# qGATE keys, generated ${new Date().toISOString()}. Keep secret: never commit this file.\n${lines.join("\n")}\n`;
  if (!values.out) {
    process.stdout.write(text);
    return;
  }
  // 'wx' = create exclusively: refuses to overwrite an existing file, atomically. Mode 0600.
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- path given by the operator on the command line
  const fh = await open(values.out, "wx", 0o600);
  try {
    await fh.writeFile(text);
  } finally {
    await fh.close();
  }
  console.error(`qgate: wrote ${values.out} (mode 0600). Add it to .gitignore; it must never be committed.`);
}

async function serve(args: string[]) {
  const { values } = parseArgs({
    args,
    options: { port: { type: "string", default: "8787" }, host: { type: "string", default: "127.0.0.1" } },
    strict: true,
  });
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("--port must be 1..65535");
  const server = await startSidecar({ port, host: values.host, env: process.env });
  console.error(
    `qgate: sidecar listening on http://${values.host}:${port} (POST /verify is loopback-only unless QGATE_VERIFY_SECRET is set)`,
  );
  const stop = () => server.close(() => process.exit(0));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

const [cmd, ...rest] = process.argv.slice(2);
try {
  if (cmd === "keygen") await keygen(rest);
  else if (cmd === "serve") await serve(rest);
  else {
    process.stdout.write(USAGE);
    process.exitCode = cmd === undefined || cmd === "--help" || cmd === "-h" ? 0 : 2;
  }
} catch (e) {
  console.error(`qgate: ${(e as Error).message}`);
  process.exitCode = 1;
}
