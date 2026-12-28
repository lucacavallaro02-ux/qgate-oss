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

    function sha256(bytes) {
      var h = new Int32Array(IV);
      var block = new Int32Array(16);
      var padded = new Uint8Array(((bytes.length + 8) >> 6) * 64 + 64);
      var i, j;
      padded.set(bytes);
      padded[bytes.length] = 0x80;
      for (i = 0; i < 4; i++) padded[padded.length - 1 - i] = ((bytes.length * 8) >>> (8 * i)) & 0xff;
      for (i = 0; i < padded.length; i += 64) {
        for (j = 0; j < 16; j++) block[j] = word(padded, i + 4 * j);
        compress(h, block);
      }
      var out = new Uint8Array(32);
      for (i = 0; i < 32; i++) out[i] = (h[i >> 2] >>> (24 - 8 * (i & 3))) & 0xff;
      return out;
    }

    // Whole search, blocking (worker). prefix is the challenge, or challenge ":" w in memory mode.
    function solveGate(prefix, d) {
      if (d < 0) throw new Error("bad challenge");
      var search = searcher(prefix);
      for (var from = 0; from < 1e9; from += 100000) {
        var n = search(d, from, 100000);
        if (n >= 0) return n;
      }
      throw new Error("no solution");
    }

    // The challenge payload (unauthenticated; only used to know what work to do and when to stop).
    function payloadOf(challenge) {
      try {
        var p = challenge.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
        return JSON.parse(atob(p + "===".slice((p.length + 3) % 4))) || {};
      } catch {
        return {};
      }
    }

    function difficultyOf(challenge) {
      var d = payloadOf(challenge).d;
      return typeof d === "number" && d >= 0 && d <= 32 ? d : -1;
    }

    /** { ln, k } when the challenge asks for memory-hard work, else null. */
    function memoryOf(challenge) {
      var m = payloadOf(challenge).m;
      return m && m.ln >= 10 && m.ln <= 17 && m.k >= 0 && m.k <= 12 ? { ln: m.ln, k: m.k } : null;
    }

    return {
      searcher: searcher,
      solveGate: solveGate,
      sha256: sha256,
      bytesOf: bytesOf,
      difficultyOf: difficultyOf,
      memoryOf: memoryOf,
    };
  }
  // Concatenated into qgate.js and qgate-worker.js by build.mjs, after core.js.
  // Experimental memory-hard work: scrypt (RFC 7914) with r = 8, p = 1 in plain JavaScript. Salsa20/8 only
  // needs 32-bit additions, xors and rotations, so no WebAssembly (and no CSP change) is needed.
  function qgateMemory(core) {
    var SALT = "qgm1";
    var R = 8;
    var WORDS = 32 * R; // one scrypt block: 128 * r bytes

    function hmac(key, message) {
      var k = key.length > 64 ? core.sha256(key) : key;
      var inner = new Uint8Array(64 + message.length);
      var outer = new Uint8Array(96);
      inner.fill(0x36, 0, 64);
      outer.fill(0x5c, 0, 64);
      for (var i = 0; i < k.length; i++) {
        inner[i] ^= k[i];
        outer[i] ^= k[i];
      }
      inner.set(message, 64);
      outer.set(core.sha256(inner), 64);
      return core.sha256(outer);
    }

    // PBKDF2-HMAC-SHA-256 with one iteration, as scrypt uses it.
    function pbkdf2(password, salt, length) {
      var out = new Uint8Array(length);
      var message = new Uint8Array(salt.length + 4);
      message.set(salt);
      for (var i = 1, o = 0; o < length; i++, o += 32) {
        message[salt.length + 2] = i >>> 8;
        message[salt.length + 3] = i & 0xff;
        out.set(hmac(password, message).subarray(0, length - o), o);
      }
      return out;
    }

    // out[oi..] = Salsa20/8(prev xor input) where prev is a[ai..] and input is b[bi..].
    function salsa(a, ai, b, bi, out, oi) {
      var y0 = a[ai] ^ b[bi],
        y1 = a[ai + 1] ^ b[bi + 1],
        y2 = a[ai + 2] ^ b[bi + 2],
        y3 = a[ai + 3] ^ b[bi + 3],
        y4 = a[ai + 4] ^ b[bi + 4],
        y5 = a[ai + 5] ^ b[bi + 5],
        y6 = a[ai + 6] ^ b[bi + 6],
        y7 = a[ai + 7] ^ b[bi + 7],
        y8 = a[ai + 8] ^ b[bi + 8],
        y9 = a[ai + 9] ^ b[bi + 9],
        y10 = a[ai + 10] ^ b[bi + 10],
        y11 = a[ai + 11] ^ b[bi + 11],
        y12 = a[ai + 12] ^ b[bi + 12],
        y13 = a[ai + 13] ^ b[bi + 13],
        y14 = a[ai + 14] ^ b[bi + 14],
        y15 = a[ai + 15] ^ b[bi + 15];
      var x0 = y0,
        x1 = y1,
        x2 = y2,
        x3 = y3,
        x4 = y4,
        x5 = y5,
        x6 = y6,
        x7 = y7,
        x8 = y8,
        x9 = y9,
        x10 = y10,
        x11 = y11,
        x12 = y12,
        x13 = y13,
        x14 = y14,
        x15 = y15,
        t;
      for (var i = 0; i < 4; i++) {
        t = (x0 + x12) | 0;
        x4 ^= (t << 7) | (t >>> 25);
        t = (x4 + x0) | 0;
        x8 ^= (t << 9) | (t >>> 23);
        t = (x8 + x4) | 0;
        x12 ^= (t << 13) | (t >>> 19);
        t = (x12 + x8) | 0;
        x0 ^= (t << 18) | (t >>> 14);
        t = (x5 + x1) | 0;
        x9 ^= (t << 7) | (t >>> 25);
        t = (x9 + x5) | 0;
        x13 ^= (t << 9) | (t >>> 23);
        t = (x13 + x9) | 0;
        x1 ^= (t << 13) | (t >>> 19);
        t = (x1 + x13) | 0;
        x5 ^= (t << 18) | (t >>> 14);
        t = (x10 + x6) | 0;
        x14 ^= (t << 7) | (t >>> 25);
        t = (x14 + x10) | 0;
        x2 ^= (t << 9) | (t >>> 23);
        t = (x2 + x14) | 0;
        x6 ^= (t << 13) | (t >>> 19);
        t = (x6 + x2) | 0;
        x10 ^= (t << 18) | (t >>> 14);
        t = (x15 + x11) | 0;
        x3 ^= (t << 7) | (t >>> 25);
        t = (x3 + x15) | 0;
        x7 ^= (t << 9) | (t >>> 23);
        t = (x7 + x3) | 0;
        x11 ^= (t << 13) | (t >>> 19);
        t = (x11 + x7) | 0;
        x15 ^= (t << 18) | (t >>> 14);
        t = (x0 + x3) | 0;
        x1 ^= (t << 7) | (t >>> 25);
        t = (x1 + x0) | 0;
        x2 ^= (t << 9) | (t >>> 23);
        t = (x2 + x1) | 0;
        x3 ^= (t << 13) | (t >>> 19);
        t = (x3 + x2) | 0;
        x0 ^= (t << 18) | (t >>> 14);
        t = (x5 + x4) | 0;
        x6 ^= (t << 7) | (t >>> 25);
        t = (x6 + x5) | 0;
        x7 ^= (t << 9) | (t >>> 23);
        t = (x7 + x6) | 0;
        x4 ^= (t << 13) | (t >>> 19);
        t = (x4 + x7) | 0;
        x5 ^= (t << 18) | (t >>> 14);
        t = (x10 + x9) | 0;
        x11 ^= (t << 7) | (t >>> 25);
        t = (x11 + x10) | 0;
        x8 ^= (t << 9) | (t >>> 23);
        t = (x8 + x11) | 0;
        x9 ^= (t << 13) | (t >>> 19);
        t = (x9 + x8) | 0;
        x10 ^= (t << 18) | (t >>> 14);
        t = (x15 + x14) | 0;
        x12 ^= (t << 7) | (t >>> 25);
        t = (x12 + x15) | 0;
        x13 ^= (t << 9) | (t >>> 23);
        t = (x13 + x12) | 0;
        x14 ^= (t << 13) | (t >>> 19);
        t = (x14 + x13) | 0;
        x15 ^= (t << 18) | (t >>> 14);
      }
      out[oi] = (y0 + x0) | 0;
      out[oi + 1] = (y1 + x1) | 0;
      out[oi + 2] = (y2 + x2) | 0;
      out[oi + 3] = (y3 + x3) | 0;
      out[oi + 4] = (y4 + x4) | 0;
      out[oi + 5] = (y5 + x5) | 0;
      out[oi + 6] = (y6 + x6) | 0;
      out[oi + 7] = (y7 + x7) | 0;
      out[oi + 8] = (y8 + x8) | 0;
      out[oi + 9] = (y9 + x9) | 0;
      out[oi + 10] = (y10 + x10) | 0;
      out[oi + 11] = (y11 + x11) | 0;
      out[oi + 12] = (y12 + x12) | 0;
      out[oi + 13] = (y13 + x13) | 0;
      out[oi + 14] = (y14 + x14) | 0;
      out[oi + 15] = (y15 + x15) | 0;
    }

    function blockMix(input, ii, out, oi) {
      var last = ii + WORDS - 16;
      var even = oi;
      var odd = oi + 16 * R;
      salsa(input, last, input, ii, out, even);
      salsa(out, even, input, ii + 16, out, odd);
      for (var i = 1; i < R; i++) {
        salsa(out, odd, input, ii + 32 * i, out, even + 16);
        even += 16;
        salsa(out, even, input, ii + 32 * i + 16, out, odd + 16);
        odd += 16;
      }
    }

    function littleEndian(bytes) {
      var words = new Int32Array(bytes.length / 4);
      for (var i = 0, o = 0; i < words.length; i++, o += 4)
        words[i] = bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | (bytes[o + 3] << 24);
      return words;
    }

    // Reused between evaluations of one search: allocating it every time would be slower.
    var table = null;

    function scrypt(password, salt, logN) {
      var N = 1 << logN;
      var p = core.bytesOf(password);
      var x = littleEndian(pbkdf2(p, core.bytesOf(salt), 4 * WORDS));
      var y = new Int32Array(WORDS);
      var i, j, k, v;
      if (table === null || table.length !== N * WORDS) table = new Int32Array(N * WORDS);
      table.set(x);
      for (i = 1; i < N; i++) blockMix(table, (i - 1) * WORDS, table, i * WORDS);
      blockMix(table, (N - 1) * WORDS, x, 0);
      for (i = 0; i < N; i++) {
        j = (x[WORDS - 16] & (N - 1)) * WORDS;
        for (k = 0; k < WORDS; k++) y[k] = x[k] ^ table[j + k];
        blockMix(y, 0, x, 0);
      }
      var b = new Uint8Array(4 * WORDS);
      for (i = 0; i < WORDS; i++) {
        v = x[i];
        b[4 * i] = v & 0xff;
        b[4 * i + 1] = (v >>> 8) & 0xff;
        b[4 * i + 2] = (v >>> 16) & 0xff;
        b[4 * i + 3] = v >>> 24;
      }
      return pbkdf2(p, b, 32);
    }

    /** Whether memory nonce w satisfies work = { ln, k } for this challenge. */
    function check(challenge, work, w) {
      var h = scrypt(challenge + ":" + w, SALT, work.ln);
      var word = ((h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3]) >>> 0;
      return Math.clz32(word) >= work.k;
    }

    /** Whole solution, blocking (worker): the memory nonce first, then the hash gate bound to it. */
    function solve(challenge) {
      var work = core.memoryOf(challenge);
      var w = 0;
      while (!check(challenge, work, w)) w++;
      table = null;
      return { n: core.solveGate(challenge + ":" + w, core.difficultyOf(challenge)), w: w };
    }

    return { scrypt: scrypt, check: check, solve: solve };
  }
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
})();
