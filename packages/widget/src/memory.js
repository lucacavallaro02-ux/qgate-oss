// Concatenated into qgate.js and qgate-worker.js by build.mjs, after core.js.
// Experimental memory-hard work: scrypt (RFC 7914) with r = 8, p = 1 in plain JavaScript. Salsa20/8 only
// needs 32-bit additions, xors and rotations, so no WebAssembly (and no CSP change) is needed.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- used by the files it is concatenated with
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
