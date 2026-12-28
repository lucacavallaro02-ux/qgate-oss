import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createQgate } from "../src/index.ts";
import { HOST, SECRET } from "./helpers.ts";

test("node adapter serves the challenge endpoint with the socket IP", async () => {
  const q = createQgate({ secret: SECRET, hostnames: [HOST, "127.0.0.1"], difficulty: 12 });
  const server = http.createServer((req, res) => q.node.challengeHandler(req, res));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  try {
    const ok = await fetch(`http://127.0.0.1:${port}/qgate/challenge?action=login`);
    assert.equal(ok.status, 200);
    assert.equal(typeof ((await ok.json()) as { challenge: string }).challenge, "string");
    const bad = await fetch(`http://127.0.0.1:${port}/qgate/challenge`, {
      headers: { origin: "https://evil.example" },
    });
    assert.equal(bad.status, 403);
  } finally {
    server.close();
  }
});
