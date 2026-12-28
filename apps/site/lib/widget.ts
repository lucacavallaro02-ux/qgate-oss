import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { WIDGET_VERSION } from "./install";

/** Version string the published browser file carries (read at build time). */
export type WidgetFile = { name: string; path: string; sri: string };

const SOURCE = join(process.cwd(), "..", "..", "packages", "server", "browser");

/** Subresource Integrity values of the files served under /widget/<version>/, computed at build time. */
export function widgetFiles(): WidgetFile[] {
  return ["qgate.js", "qgate-worker.js"].map((name) => {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed file names in this repo, read at build time
    const code = readFileSync(join(SOURCE, name));
    return {
      name,
      path: `/widget/${WIDGET_VERSION}/${name}`,
      sri: `sha384-${createHash("sha384").update(code).digest("base64")}`,
    };
  });
}

/** Exact release in the file header, e.g. 2.0.0-beta.1. */
export function widgetRelease(): string {
  const head = readFileSync(join(SOURCE, "qgate.js"), "utf8").slice(0, 200);
  return /qgate\.js (\S+)/.exec(head)?.[1] ?? WIDGET_VERSION;
}
