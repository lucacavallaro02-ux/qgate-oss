/* global qgateCore, qgateMemory -- defined in core.js and memory.js, concatenated by build.mjs */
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
  var core = qgateCore();
  var memory = qgateMemory(core);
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
  document.addEventListener(
    "pointerdown",
    function () {
      interactions++;
    },
    { passive: true, capture: true },
  );
  document.addEventListener(
    "keydown",
    function () {
      interactions++;
    },
    { passive: true, capture: true },
  );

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
        if (m.type === "solved" && typeof m.n === "number") resolve({ n: m.n, w: m.w });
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
      function gate(prefix, w) {
        var search = core.searcher(prefix);
        var from = 0;
        (function step() {
          var n = search(d, from, 4000);
          from += 4000;
          if (n >= 0) return resolve({ n: n, w: w });
          if (from > 1e9) return reject(new Error("no solution"));
          setTimeout(step, 0);
        })();
      }
      var work = core.memoryOf(challenge);
      if (!work) return gate(challenge);
      // One scrypt evaluation per slice: the shortest step there is, tens of ms on a desktop.
      (function next(w) {
        if (memory.check(challenge, work, w)) return gate(challenge + ":" + w, w);
        setTimeout(function () {
          next(w + 1);
        }, 0);
      })(0);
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
        if (!r.ok) throw new Error((j && j.error) || "error");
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
        staleWhileHidden: false,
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
          // Hidden tab: no background CPU or requests; refreshed when the tab is visible again.
          if (document.visibilityState === "hidden") s.staleWhileHidden = true;
          else quiet(run(s, true));
        },
        Math.max(1000, expiresAt - Date.now() - REFRESH_BEFORE_MS),
      );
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
        return solve(c.challenge).then(function (r) {
          var payload = { c: c.challenge, n: String(r.n), s: signals() };
          if (r.w !== undefined) payload.w = String(r.w);
          if (!answerUrl) return { value: b64urlOf(JSON.stringify(payload)), expiresAt: localExpiry };
          // Token mode: exchange the solution for an ML-DSA-65 pass token on the same origin.
          return getJson(answerUrl, {
            method: "POST",
            credentials: "same-origin",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              challenge: payload.c,
              nonce: payload.n,
              memoryNonce: payload.w,
              signals: payload.s,
            }),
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
        emit(s, "qgate:error", { code: String((e && e.message) || "error") });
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
    if (document.visibilityState === "hidden") return;
    for (var i = 0; i < attached.length; i++) {
      var s = attached[i];
      if (s.staleWhileHidden) {
        s.staleWhileHidden = false;
        quiet(run(s, true));
      }
    }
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
    // A value is single use. After the browser has read the form (the submit event comes first),
    // prepare a fresh one for pages that stay open (AJAX forms, failed logins). No preventDefault.
    form.addEventListener("submit", function () {
      setTimeout(function () {
        if (s.value) quiet(run(s, true));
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
              if (n.matches && (n.matches("form[data-qgate]") || n.matches(".g-recaptcha"))) attach(n.closest("form"));
              scan(n);
            }
          }
      }).observe(document.documentElement, { childList: true, subtree: true });
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
