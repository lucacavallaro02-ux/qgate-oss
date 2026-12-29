/*! qGATE qgate.js 2.0.0-beta.1 | Apache-2.0 | https://github.com/lucacavallaro02-ux/qgate-oss */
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
  // qgate.js: runs next to the reCAPTCHA a form already has. It never reads, wraps or replaces
  // the reCAPTCHA global, its callbacks or its response field, never calls preventDefault and never
  // re-submits. It only writes <input type="hidden" name="qgate-response"> into the form.
  // No UI, no cookies, no storage, no third-party requests, no dynamic code, no HTML strings.
  (function () {
    "use strict";
    if (typeof window === "undefined" || window.qgate) return;

    var ACTION_RE = /^[A-Za-z0-9_/-]{1,64}$/;
    var FIELD = "qgate-response";
    var REFRESH_BEFORE_MS = 15000;
    // Every challenge counts towards the visitor's limit, so none is requested for a page nobody uses.
    var IDLE_MS = 30 * 60000;
    var AFTER_SUBMIT_MS = 3000;
    var core = qgateCore();
    var script = document.currentScript;

    function attr(name) {
      return script && script.getAttribute ? script.getAttribute(name) : null;
    }

    // Same-origin URL from an attribute, or null (cross-origin, javascript:, //host are all refused).
    function sameOrigin(value, fallback) {
      var raw = value === null || value === "" ? fallback : value;
      if (raw === null) return null;
      try {
        var u = new URL(raw, location.href);
        if (u.origin !== location.origin || (u.protocol !== "https:" && u.protocol !== "http:")) return null;
        return u;
      } catch {
        return null;
      }
    }

    var endpoint = sameOrigin(attr("data-endpoint"), "/qgate/challenge");
    var answerUrl = sameOrigin(attr("data-answer"), null);
    var startOnLoad = attr("data-start") === "load";
    // The worker file sits next to qgate.js; a cross-origin script cannot start it (main-thread fallback).
    var workerUrl = script && script.src ? sameOrigin(new URL("qgate-worker.js", script.src).href, null) : null;

    var interactions = 0;
    var lastActive = Date.now();
    function onActivity(type, isInteraction) {
      document.addEventListener(
        type,
        function () {
          if (isInteraction) interactions++;
          lastActive = Date.now();
          renewStale();
        },
        { passive: true, capture: true },
      );
    }
    onActivity("pointerdown", true);
    onActivity("keydown", true);
    onActivity("pointermove", false);

    function signals() {
      var ua = navigator.userAgent || "";
      return {
        webdriver: navigator.webdriver === true,
        headless: /HeadlessChrome|PhantomJS/.test(ua),
        interactions: Math.min(interactions, 100000),
      };
    }

    function b64urlOf(text) {
      var bytes = new TextEncoder().encode(text);
      var bin = "";
      for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }

    // ---- solving ----

    function solveInWorker(challenge) {
      return new Promise(function (resolve, reject) {
        if (!workerUrl || typeof Worker === "undefined") return reject(new Error("no worker"));
        var w;
        try {
          w = new Worker(workerUrl.href);
        } catch (err) {
          return reject(err);
        }
        w.onmessage = function (e) {
          w.terminate();
          var m = e.data || {};
          if (m.type === "solved" && typeof m.n === "number") resolve(m.n);
          else reject(new Error("worker failed"));
        };
        w.onerror = function (e) {
          w.terminate();
          if (e && e.preventDefault) e.preventDefault();
          reject(new Error("worker failed"));
        };
        w.postMessage({ type: "solve", c: challenge });
      });
    }

    // Fallback (worker blocked by CSP or cross-origin script): small slices keep the page responsive.
    function solveInline(challenge) {
      return new Promise(function (resolve, reject) {
        var d = core.difficultyOf(challenge);
        if (d < 0) return reject(new Error("bad challenge"));
        var search = core.searcher(challenge);
        var from = 0;
        (function step() {
          var n = search(d, from, 4000);
          from += 4000;
          if (n >= 0) return resolve(n);
          if (from > 1e9) return reject(new Error("no solution"));
          setTimeout(step, 0);
        })();
      });
    }

    function solve(challenge) {
      return solveInWorker(challenge).catch(function () {
        return solveInline(challenge);
      });
    }

    function getJson(url, init) {
      return fetch(url.href, init).then(function (r) {
        return r.json().then(function (j) {
          if (!r.ok) {
            var err = new Error((j && j.error) || "error");
            err.retryAfter = Number(r.headers.get("retry-after")) || 0;
            throw err;
          }
          return j;
        });
      });
    }

    // ---- forms ----

    var states = new WeakMap();

    function stateOf(form) {
      var s = states.get(form);
      if (!s) {
        var a = form.getAttribute("data-qgate-action");
        s = {
          form: form,
          action: a && ACTION_RE.test(a) ? a : "default",
          input: null,
          pending: null,
          value: "",
          expiresAt: 0,
          timer: 0,
          started: false,
          stale: false,
        };
        states.set(form, s);
      }
      return s;
    }

    function fieldOf(s) {
      if (s.input && s.input.form === s.form) return s.input;
      var existing = s.form.querySelector('input[name="' + FIELD + '"]');
      if (existing) {
        s.input = existing;
      } else {
        s.input = document.createElement("input");
        s.input.type = "hidden";
        s.input.name = FIELD;
        s.form.appendChild(s.input);
      }
      return s.input;
    }

    function emit(s, name, detail) {
      var ev;
      try {
        ev = new CustomEvent(name, { bubbles: true, detail: detail || {} });
      } catch {
        return;
      }
      s.form.dispatchEvent(ev);
    }

    function setValue(s, value, expiresAt) {
      s.value = value;
      s.expiresAt = expiresAt;
      fieldOf(s).value = value;
      clearTimeout(s.timer);
      if (value) {
        s.timer = setTimeout(
          function () {
            renew(s);
          },
          Math.max(1000, expiresAt - Date.now() - REFRESH_BEFORE_MS),
        );
      }
    }

    // Hidden or abandoned page: no background CPU or requests; renewed as soon as somebody is back.
    function renew(s) {
      if (document.visibilityState === "hidden" || Date.now() - lastActive > IDLE_MS) s.stale = true;
      else quiet(run(s, true));
    }

    function renewStale() {
      if (document.visibilityState === "hidden") return;
      for (var i = 0; i < attached.length; i++) {
        if (!attached[i].stale) continue;
        attached[i].stale = false;
        quiet(run(attached[i], true));
      }
    }

    // Fetches a challenge, solves it and fills the field. The old value stays until a new one is ready.
    function run(s, refresh) {
      if (!endpoint) {
        emit(s, "qgate:error", { code: "bad-endpoint" });
        return Promise.reject(new Error("qgate: data-endpoint must be a same-origin URL"));
      }
      if (s.pending) return s.pending;
      if (!refresh && s.value && Date.now() < s.expiresAt - 5000) return Promise.resolve(s.value);
      var url = new URL(endpoint.href);
      url.searchParams.set("action", s.action);
      s.pending = getJson(url, { credentials: "same-origin", cache: "no-store" })
        .then(function (c) {
          if (!c || typeof c.challenge !== "string") throw new Error("bad-challenge");
          var ttlMs = Math.max(30000, ((c.expiresAt || 0) - Math.floor(Date.now() / 1000)) * 1000);
          var localExpiry = Date.now() + Math.min(ttlMs, 600000);
          return solve(c.challenge).then(function (n) {
            var payload = { c: c.challenge, n: String(n), s: signals() };
            if (!answerUrl) return { value: b64urlOf(JSON.stringify(payload)), expiresAt: localExpiry };
            // Token mode: exchange the solution for an ML-DSA-65 pass token on the same origin.
            return getJson(answerUrl, {
              method: "POST",
              credentials: "same-origin",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ challenge: payload.c, nonce: payload.n, signals: payload.s }),
            }).then(function (a) {
              if (!a || typeof a.token !== "string") throw new Error("bad-answer");
              return { value: a.token, expiresAt: localExpiry };
            });
          });
        })
        .then(function (r) {
          setValue(s, r.value, r.expiresAt);
          emit(s, "qgate:ready");
          return r.value;
        })
        .catch(function (e) {
          // On failure the field is left empty (or keeps a still-valid value): the server's failMode decides.
          if (Date.now() >= s.expiresAt) setValue(s, "", 0);
          var detail = { code: String((e && e.message) || "error") };
          if (e && e.retryAfter) detail.retryAfter = e.retryAfter; // seconds
          emit(s, "qgate:error", detail);
          throw e;
        })
        .finally(function () {
          s.pending = null;
        });
      return s.pending;
    }

    function quiet(p) {
      p.catch(function () {});
    }

    var attached = [];
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState !== "hidden") lastActive = Date.now();
      renewStale();
    });

    function attach(form) {
      if (!(form instanceof HTMLFormElement)) return;
      var s = stateOf(form);
      if (s.started) return;
      s.started = true;
      attached.push(s);
      fieldOf(s);
      var start = function () {
        form.removeEventListener("focusin", start, true);
        form.removeEventListener("pointerdown", start, true);
        form.removeEventListener("keydown", start, true);
        quiet(run(s, false));
      };
      if (startOnLoad) start();
      else {
        form.addEventListener("focusin", start, true);
        form.addEventListener("pointerdown", start, true);
        form.addEventListener("keydown", start, true);
      }
      // A value is single use. After the browser has read the form (the submit event comes first), mark it
      // used, and prepare a fresh one if the page stays open (AJAX forms, failed logins): most submits leave
      // the page, and the request would be wasted. execute() never waits for this. No preventDefault.
      form.addEventListener("submit", function () {
        setTimeout(function () {
          if (!s.value) return;
          s.expiresAt = 0;
          clearTimeout(s.timer);
          s.timer = setTimeout(function () {
            renew(s);
          }, AFTER_SUBMIT_MS);
        }, 0);
      });
    }

    function scan(root) {
      var forms = (root.querySelectorAll ? root : document).querySelectorAll("form[data-qgate]");
      for (var i = 0; i < forms.length; i++) attach(forms[i]);
      var rc = (root.querySelectorAll ? root : document).querySelectorAll(".g-recaptcha");
      for (var j = 0; j < rc.length; j++) if (rc[j].closest) attach(rc[j].closest("form"));
    }

    function formFrom(arg) {
      if (arg instanceof HTMLFormElement) return arg;
      if (arg && arg.closest) return arg.closest("form");
      var f = document.querySelector("form[data-qgate]");
      if (f) return f;
      var rc = document.querySelector(".g-recaptcha");
      return rc ? rc.closest("form") : null;
    }

    function benchInline(ms) {
      var s = core.searcher("qgc1.bench." + "x".repeat(200));
      var hashes = 0;
      var t0 = performance.now();
      while (performance.now() - t0 < ms) {
        s(256, hashes, 2000);
        hashes += 2000;
      }
      return { hashes: hashes, ms: performance.now() - t0 };
    }

    window.qgate = Object.freeze({
      /** Resolves the current value (solving first if needed), e.g. before running reCAPTCHA v3 or invisible. */
      execute: function (form) {
        var f = formFrom(form);
        if (!f) return Promise.reject(new Error("qgate: no form"));
        attach(f);
        return run(stateOf(f), false);
      },
      /** Drops the current value and prepares a new one. */
      reset: function (form) {
        var f = formFrom(form);
        if (!f) return;
        var s = stateOf(f);
        setValue(s, "", 0);
        if (s.started) quiet(run(s, true));
      },
      /** Hash rate of this device, for choosing a difficulty: { hashRate (H/s), cores, mode }. */
      benchmark: function (ms) {
        var dur = Math.min(Math.max(Number(ms) || 2000, 100), 10000);
        var done = function (r, mode) {
          return {
            hashRate: Math.round((r.hashes / r.ms) * 1000),
            cores: navigator.hardwareConcurrency || 1,
            mode: mode,
          };
        };
        return new Promise(function (resolve) {
          if (!workerUrl || typeof Worker === "undefined") return resolve(done(benchInline(dur), "main"));
          var w;
          try {
            w = new Worker(workerUrl.href);
          } catch {
            return resolve(done(benchInline(dur), "main"));
          }
          w.onmessage = function (e) {
            w.terminate();
            var m = e.data || {};
            resolve(m.type === "bench" ? done(m, "worker") : done(benchInline(dur), "main"));
          };
          w.onerror = function (e) {
            w.terminate();
            if (e && e.preventDefault) e.preventDefault();
            resolve(done(benchInline(dur), "main"));
          };
          w.postMessage({ type: "bench", ms: dur });
        });
      },
      version: "2.0.0-beta.1",
    });

    function boot() {
      scan(document);
      if (typeof MutationObserver === "function") {
        new MutationObserver(function (records) {
          for (var i = 0; i < records.length; i++)
            for (var j = 0; j < records[i].addedNodes.length; j++) {
              var n = records[i].addedNodes[j];
              if (n.nodeType === 1) {
                if (n.matches && (n.matches("form[data-qgate]") || n.matches(".g-recaptcha")))
                  attach(n.closest("form"));
                scan(n);
              }
            }
        }).observe(document.documentElement, { childList: true, subtree: true });
      }
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  })();
})();
