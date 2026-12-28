// Shared by the Node examples: loads .env.qgate, creating it with fresh keys on the first run.
// The file is written with mode 0600 and is git-ignored; never commit it.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { generateSecret } from "qgate";

export function loadQgateEnv(path = ".env.qgate") {
  if (!process.env.QGATE_SECRET) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the example's own .env.qgate
    if (!existsSync(path)) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- the example's own .env.qgate
      writeFileSync(path, `# qGATE keys for this example. Never commit.\nQGATE_SECRET=${generateSecret()}\n`, {
        mode: 0o600,
        flag: "wx",
      });
      console.warn(`qgate example: created ${path} with a new secret`);
    }
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the example's own .env.qgate
    for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
      const m = /^([A-Z_]+)=(.*)$/.exec(line.trim());
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    }
  }
}
