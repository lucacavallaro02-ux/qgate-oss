/* global qgateCore, qgateMemory -- defined in core.js and memory.js, concatenated by build.mjs */
// qgate-worker.js: runs the proof of work off the main thread. Same-origin file (worker-src 'self').
// Messages in:  { type: "solve", c: challenge }  |  { type: "bench", ms: number }
// Messages out: { type: "solved", n: nonce, w?: memory nonce } |  { type: "bench", hashes, ms }  |  { type: "error" }
var core = qgateCore();
var memory = qgateMemory(core);
self.onmessage = function (e) {
  var m = e.data || {};
  try {
    if (m.type === "solve" && typeof m.c === "string") {
      var r = core.memoryOf(m.c) ? memory.solve(m.c) : { n: core.solveGate(m.c, core.difficultyOf(m.c)) };
      self.postMessage({ type: "solved", n: r.n, w: r.w });
    } else if (m.type === "bench") {
      var ms = Math.min(Math.max(Number(m.ms) || 1000, 100), 10000);
      var s = core.searcher("qgc1.bench." + "x".repeat(200));
      var hashes = 0;
      var t0 = performance.now();
      // d = 256 never matches: every call hashes the whole slice.
      while (performance.now() - t0 < ms) {
        s(256, hashes, 5000);
        hashes += 5000;
      }
      self.postMessage({ type: "bench", hashes: hashes, ms: performance.now() - t0 });
    }
  } catch {
    self.postMessage({ type: "error" });
  }
};
