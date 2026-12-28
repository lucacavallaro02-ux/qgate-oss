// node:http / Express / Fastify adapters around the Web-standard handlers.
import type { IncomingMessage, ServerResponse } from "node:http";
import { MAX_BODY } from "./http.ts";

type WebHandler = (req: Request, ctx?: { ip?: string }) => Promise<Response>;

export function toRequest(req: IncomingMessage, body?: Uint8Array<ArrayBuffer>): Request {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) for (const x of v) headers.append(k, x);
    else headers.set(k, v);
  }
  // The URL's host is a placeholder: hostname checks read the headers, never this URL.
  const url = new URL(req.url ?? "/", "http://qgate.invalid");
  return new Request(url, { method: req.method ?? "GET", headers, ...(body ? { body } : {}) });
}

export async function readNodeBody(req: IncomingMessage): Promise<Uint8Array<ArrayBuffer>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    const b = c as Buffer;
    size += b.length;
    if (size > MAX_BODY) throw new Error("body too large");
    chunks.push(b);
  }
  const all = Buffer.concat(chunks);
  return new Uint8Array(all.buffer.slice(all.byteOffset, all.byteOffset + all.byteLength));
}

export async function sendResponse(res: ServerResponse, r: Response): Promise<void> {
  const headers: Record<string, string> = {};
  r.headers.forEach((v, k) => {
    headers[k] = v;
  });
  res.writeHead(r.status, headers);
  res.end(Buffer.from(await r.arrayBuffer()));
}

/** Wraps a Web handler for (req, res, next). Express: errors go to next(err); plain node: 500. */
export function nodeAdapter(handler: WebHandler) {
  return (req: IncomingMessage, res: ServerResponse, next?: (err?: unknown) => void): void => {
    void (async () => {
      let body: Uint8Array<ArrayBuffer> | undefined;
      if (req.method === "POST") {
        try {
          body = await readNodeBody(req);
        } catch {
          res.writeHead(400, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
          res.end('{"error":"bad-request"}');
          return;
        }
      }
      const r = await handler(toRequest(req, body), { ip: req.socket.remoteAddress ?? undefined });
      await sendResponse(res, r);
    })().catch((err: unknown) => {
      if (next) next(err);
      else if (!res.headersSent) {
        res.writeHead(500);
        res.end();
      }
    });
  };
}
