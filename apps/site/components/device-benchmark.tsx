"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import type { BenchEvent } from "@/lib/demo/bench.worker";
import { WIDGET_VERSION } from "@/lib/install";
import { BASE_PATH } from "@/lib/site";

type QgateBrowser = { benchmark: (ms?: number) => Promise<{ hashRate: number; cores: number }> };
declare global {
  interface Window {
    qgate?: QgateBrowser;
  }
}

/** Typical challenge: 16 leading zero bits, i.e. about 2^16 hashes on average. */
const NORMAL_BITS = 16;
const RUN_MS = 1500;

let loader: Promise<QgateBrowser | null> | null = null;
/** The real add-on (same origin, version-pinned). Null when this build doesn't publish it. */
function loadQgate(): Promise<QgateBrowser | null> {
  loader ??= new Promise((resolve) => {
    if (window.qgate?.benchmark) return resolve(window.qgate);
    const s = document.createElement("script");
    s.src = `${BASE_PATH}/widget/${WIDGET_VERSION}/qgate.js`;
    s.async = true;
    s.onload = () => resolve(window.qgate?.benchmark ? window.qgate : null);
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
  return loader;
}

function fallback(): Promise<{ hashRate: number; cores: number }> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL("../lib/demo/bench.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<BenchEvent>) => {
      w.terminate();
      resolve({ hashRate: (e.data.hashes / e.data.ms) * 1000, cores: navigator.hardwareConcurrency || 1 });
    };
    w.onerror = () => {
      w.terminate();
      reject(new Error("worker failed"));
    };
    w.postMessage({ ms: RUN_MS });
  });
}

export function DeviceBenchmark() {
  const t = useTranslations("playground");
  const demo = useTranslations("demo");
  const f = useFormatter();
  const [state, setState] = useState<"idle" | "running" | "done" | "error">("idle");
  const [result, setResult] = useState<{ hashRate: number; cores: number } | null>(null);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  async function run() {
    setState("running");
    setResult(null);
    try {
      const q = await loadQgate();
      const r = q ? await q.benchmark(RUN_MS) : await fallback();
      if (!alive.current) return;
      setResult(r);
      setState("done");
    } catch {
      if (alive.current) setState("error");
    }
  }

  const normalMs = result ? (2 ** NORMAL_BITS / result.hashRate) * 1000 : null;
  const rows: [string, string][] = [
    [t("benchRate"), result ? f.number(Math.round(result.hashRate)) : "—"],
    [t("benchCores"), result ? f.number(result.cores) : "—"],
    [t("benchTime"), normalMs !== null ? demo("ms", { n: f.number(Math.round(normalMs)) }) : "—"],
  ];

  return (
    <div className="card p-6 sm:p-8">
      <h2 className="text-2xl font-semibold">{t("benchTitle")}</h2>
      <p className="mt-3 leading-relaxed text-ink/80">{t("benchBody")}</p>
      <button type="button" className="btn btn-primary mt-6" onClick={run} disabled={state === "running"}>
        {state === "running" && (
          <span
            className="h-4 w-4 animate-[spin_0.9s_linear_infinite] rounded-full border-2 border-paper border-t-transparent"
            aria-hidden="true"
          />
        )}
        {state === "running" ? t("benchRunning") : t("benchRun")}
      </button>
      <dl className="mt-6 grid gap-3 sm:grid-cols-3" aria-live="polite">
        {rows.map(([k, v]) => (
          <div key={k} className="rounded-2xl bg-bone px-4 py-3">
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="mt-1 font-mono text-lg text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      {state === "error" && (
        <p className="mt-4 text-sm text-danger" role="alert">
          {demo("failed")}
        </p>
      )}
      <p className="mt-4 text-sm text-muted">{t("benchNote")}</p>
    </div>
  );
}
