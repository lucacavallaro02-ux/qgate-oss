/*! qGATE qgate-worker.js 2.0.0-beta.1 | Apache-2.0 | https://github.com/lucacavallaro02-ux/qgate-oss */
(function () {
  "use strict";
  // Concatenated into qgate.js and qgate-worker.js by build.mjs.
  // qGATE proof-of-work core: SHA-256(challenge ":" nonce) with >= d leading zero bits, nonces tried
  // sequentially from 0 (the server reads (nonce+1)/elapsed as a lower bound on the solver's speed).
  // Midstate: the fixed prefix is compressed once; each nonce only hashes the last one or two blocks.
  // Same algorithm as @qgate/protocol (solveChallenge / powHash). No dependencies, no dynamic code.
  function qgateCore() {
    var K = new Int32Array([
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98,
      0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
      0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8,
      0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
      0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819,
      0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
      0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
      0xc67178f2,
    ]);
    var IV = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var W = new Int32Array(64);

    // One compression of the 16 words in w into state h (Int32Array of 8), in place.
    function compress(h, w) {
      var i, t1, t2, x, y;
      for (i = 0; i < 16; i++) W[i] = w[i];
      for (i = 16; i < 64; i++) {
        x = W[i - 15];
        y = W[i - 2];
        W[i] =
          ((((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) +
            W[i - 7] +
            (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10)) +
            W[i - 16]) |
          0;
      }
      var a = h[0],
        b = h[1],
        c = h[2],
        d = h[3],
        e = h[4],
        f = h[5],
        g = h[6],
        k = h[7];
      for (i = 0; i < 64; i++) {
        t1 =
          (k +
            (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) +
            ((e & f) ^ (~e & g)) +
            K[i] +
            W[i]) |
          0;
        t2 =
          ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) +
            ((a & b) ^ (a & c) ^ (b & c))) |
          0;
        k = g;
        g = f;
        f = e;
        e = (d + t1) | 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) | 0;
      }
      h[0] = (h[0] + a) | 0;
      h[1] = (h[1] + b) | 0;
      h[2] = (h[2] + c) | 0;
      h[3] = (h[3] + d) | 0;
      h[4] = (h[4] + e) | 0;
      h[5] = (h[5] + f) | 0;
      h[6] = (h[6] + g) | 0;
      h[7] = (h[7] + k) | 0;
    }

    function zeroBits(h) {
      var bits = 0;
      for (var i = 0; i < 8; i++) {
        if (h[i] === 0) {
          bits += 32;
          continue;
        }
        return bits + Math.clz32(h[i]);
      }
      return bits;
    }

    // ASCII only: the challenge is base64url and dots, the nonce decimal digits.
    function bytesOf(s) {
      var out = new Uint8Array(s.length);
      for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
      return out;
    }

    function word(bytes, o) {
      return (bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3];
    }

    // Prepares a search over prefix = challenge + ":".
    function searcher(challenge) {
      var prefix = bytesOf(challenge + ":");
      var mid = new Int32Array(IV);
      var block = new Int32Array(16);
      var full = prefix.length - (prefix.length % 64);
      var i, j;
      for (i = 0; i < full; i += 64) {
        for (j = 0; j < 16; j++) block[j] = word(prefix, i + 4 * j);
        compress(mid, block);
      }
      var rest = prefix.subarray(full);
      var tail = new Uint8Array(128);
      var h = new Int32Array(8);
      var totalPrefix = prefix.length;

      // Leading zero bits of SHA-256(prefix + String(n)).
      function bitsFor(n) {
        var digits = String(n);
        var len = rest.length + digits.length;
        tail.fill(0);
        tail.set(rest, 0);
        for (var q = 0; q < digits.length; q++) tail[rest.length + q] = digits.charCodeAt(q);
        tail[len] = 0x80;
        var blocks = len + 9 <= 64 ? 1 : 2;
        var bitLen = (totalPrefix + digits.length) * 8;
        var end = blocks * 64;
        // Message length in bits, big-endian; it fits in 32 bits (challenges are < 4 KB).
        tail[end - 4] = (bitLen >>> 24) & 0xff;
        tail[end - 3] = (bitLen >>> 16) & 0xff;
        tail[end - 2] = (bitLen >>> 8) & 0xff;
        tail[end - 1] = bitLen & 0xff;
        h.set(mid);
        for (var bk = 0; bk < blocks; bk++) {
          for (var w = 0; w < 16; w++) block[w] = word(tail, bk * 64 + 4 * w);
          compress(h, block);
        }
        return zeroBits(h);
      }

      // Searches [from, from + count); returns the first nonce with >= d zero bits, or -1.
      return function search(d, from, count) {
        for (var n = from; n < from + count; n++) if (bitsFor(n) >= d) return n;
        return -1;
      };
    }

    // Reads d from the challenge payload (unauthenticated; only used to know when to stop).
    function difficultyOf(challenge) {
      try {
        var p = challenge.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
        var d = JSON.parse(atob(p + "===".slice((p.length + 3) % 4))).d;
        return typeof d === "number" && d >= 0 && d <= 32 ? d : -1;
      } catch {
        return -1;
      }
    }

    return { searcher: searcher, difficultyOf: difficultyOf };
  }
  // qgate-worker.js: runs the proof of work off the main thread. Same-origin file (worker-src 'self').
  // Messages in:  { type: "solve", c: challenge }  |  { type: "bench", ms: number }
  // Messages out: { type: "solved", n: nonce }    |  { type: "bench", hashes, ms }  |  { type: "error" }
  var core = qgateCore();
  self.onmessage = function (e) {
    var m = e.data || {};
    try {
      if (m.type === "solve" && typeof m.c === "string") {
        var d = core.difficultyOf(m.c);
        if (d < 0) throw new Error("bad challenge");
        var search = core.searcher(m.c);
        var n = -1;
        for (var from = 0; n < 0 && from < 1e9; from += 100000) n = search(d, from, 100000);
        if (n < 0) throw new Error("no solution");
        self.postMessage({ type: "solved", n: n });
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
})();
