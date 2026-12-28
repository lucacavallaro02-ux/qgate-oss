// Serves out/ under /qgate-oss (like a GitHub Pages project site) for the e2e tests. No dependencies.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const root = join(import.meta.dirname, "..", "out");
const base = process.env.QGATE_BASE_PATH ?? "/qgate-oss";
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".txt": "text/plain",
  ".xml": "application/xml",
  ".woff2": "font/woff2",
};
createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  if (!url.pathname.startsWith(base)) return res.writeHead(404).end();
  let p = normalize(join(root, decodeURIComponent(url.pathname.slice(base.length))));
  if (!p.startsWith(root)) return res.writeHead(403).end();
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- path checked to stay inside out/ above
    if ((await stat(p)).isDirectory()) p = join(p, "index.html");
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- same checked path
    const body = await readFile(p);
    res.writeHead(200, { "content-type": types[extname(p)] ?? "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404, { "content-type": types[".html"] }).end(await readFile(join(root, "404.html")));
  }
}).listen(Number(process.env.PORT ?? 4173), "127.0.0.1");
