"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import type { DemoEvent } from "@/lib/demo/demo.worker";
import { IconCheck, IconRefresh } from "./icons";

type Phase = "idle" | "solving" | "signing" | "done" | "error";
const DIFFICULTY = 16;

export function DemoWidget() {
  const t = useTranslations("demo");
  const f = useFormatter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [hashes, setHashes] = useState(0);
  const [solveMs, setSolveMs] = useState<number | null>(null);
  const [signed, setSigned] = useState<Extract<DemoEvent, { type: "signed" }> | null>(null);
  const worker = useRef<Worker | null>(null);

  useEffect(() => () => worker.current?.terminate(), []);

  function run() {
    worker.current?.terminate();
    setHashes(0);
    setSolveMs(null);
    setSigned(null);
    setPhase("solving");
    const w = new Worker(new URL("../lib/demo/demo.worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    w.onmessage = (e: MessageEvent<DemoEvent>) => {
      const m = e.data;
      if (m.type === "progress") setHashes(m.hashes);
      if (m.type === "solved") {
        setHashes(m.hashes);
        setSolveMs(m.ms);
        setPhase("signing");
      }
      if (m.type === "signed") {
        setSigned(m);
        setPhase("done");
        w.terminate();
      }
      if (m.type === "error") {
        setPhase("error");
        w.terminate();
      }
    };
    w.onerror = () => setPhase("error");
    w.postMessage({ type: "run", difficulty: DIFFICULTY });
  }

  const busy = phase === "solving" || phase === "signing";
  const status = { idle: t("idle"), solving: t("solving"), signing: t("signing"), done: t("done"), error: t("failed") }[
    phase
  ];

  const rows: [string, string][] = [
    [t("difficulty"), t("bits", { n: DIFFICULTY })],
    [t("hashes"), hashes ? f.number(hashes) : "—"],
    [t("solveTime"), solveMs !== null ? t("ms", { n: f.number(solveMs) }) : "—"],
    [t("signature"), signed ? `ML-DSA-65 · ${t("bytes", { n: f.number(signed.sigBytes) })}` : "—"],
    [t("signTime"), signed ? t("ms", { n: f.number(signed.signMs) }) : "—"],
    [t("verifyTime"), signed ? t("ms", { n: f.number(signed.verifyMs) }) : "—"],
  ];

  return (
    <div className="card overflow-hidden shadow-[var(--shadow-soft)]">
      <div className="flex items-center justify-between gap-4 border-b border-line p-5 sm:p-6">
        <button
          type="button"
          role="checkbox"
          aria-checked={phase === "done"}
          aria-busy={busy}
          disabled={busy}
          onClick={run}
          className="group flex min-h-12 items-center gap-4 rounded-2xl pe-3 text-start"
        >
          <span
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border-2 transition-all duration-300 ${
              phase === "done"
                ? "border-ok bg-ok text-white"
                : busy
                  ? "border-line-strong"
                  : "border-line-strong bg-white group-hover:border-navy"
            }`}
          >
            {busy && (
              <span className="h-5 w-5 animate-[spin_0.9s_linear_infinite] rounded-full border-2 border-copper border-t-transparent" />
            )}
            {phase === "done" && <IconCheck className="h-5 w-5" strokeWidth={2.6} />}
          </span>
          <span>
            <span className="block text-base font-semibold text-ink">{t("checkbox")}</span>
            <span className="block text-sm text-muted" aria-live="polite">
              {status}
            </span>
          </span>
        </button>
        <div className="text-end text-[0.7rem] leading-tight text-muted" translate="no">
          <span className="block font-semibold text-navy">qGATE</span>ML-DSA-65
        </div>
      </div>
      <dl className="grid grid-cols-2 sm:grid-cols-3">
        {rows.map(([k, v]) => (
          <div
            key={k}
            className="border-b border-line p-4 even:border-s sm:border-s sm:[&:nth-child(3n+1)]:border-s-0 sm:p-5"
          >
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="mt-1 font-mono text-[0.95rem] tabular-nums text-ink" translate="no">
              {v}
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex min-h-[4.5rem] items-center justify-between gap-4 p-4 sm:p-5">
        <p className="min-w-0 flex-1 truncate font-mono text-xs text-muted" translate="no" title={signed?.token}>
          {signed ? (
            <>
              <span className="me-2 inline-flex items-center gap-1 rounded-full bg-ok-soft px-2 py-0.5 font-sans text-[0.72rem] font-semibold text-ok">
                <IconCheck className="h-3 w-3" strokeWidth={3} />
                {t("valid")}
              </span>
              {signed.token.slice(0, 64)}…
            </>
          ) : (
            <span className="font-sans">{t("token")}: —</span>
          )}
        </p>
        {phase === "done" || phase === "error" ? (
          <button type="button" onClick={run} className="btn btn-secondary shrink-0 px-4 text-sm">
            <IconRefresh className="h-4 w-4" />
            {t("again")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
