import { IconShield } from "./icons";

function Node({ label, sub, accent = false }: { label: string; sub: string; accent?: boolean }) {
  return (
    <div
      className={`relative z-10 flex w-full min-w-0 flex-col items-center gap-2 rounded-2xl border px-4 py-3 text-center sm:w-auto ${accent ? "border-navy bg-navy text-paper" : "border-line bg-paper text-ink"}`}
    >
      {accent && <IconShield className="h-5 w-5 text-[#e08a5c]" />}
      <span className="text-sm font-semibold">{label}</span>
      <span className={`font-mono text-[0.7rem] ${accent ? "text-paper/70" : "text-muted"}`} translate="no">
        {sub}
      </span>
    </div>
  );
}

function Wire({ delay = 0 }: { delay?: number }) {
  return (
    <div className="relative h-6 w-px bg-line-strong sm:h-px sm:w-auto sm:flex-1 rtl:-scale-x-100" aria-hidden="true">
      <div
        className="qg-travel absolute inset-y-0 start-0 hidden w-full sm:block"
        style={{ animationDelay: `${delay}ms` }}
      >
        <span className="absolute -top-[3px] start-0 h-[7px] w-[7px] -translate-x-1/2 rounded-full bg-copper shadow-[0_0_12px_2px_rgba(224,138,92,0.7)]" />
      </div>
    </div>
  );
}

export function FlowDiagram({ visitor, edge, server }: { visitor: string; edge: string; server: string }) {
  return (
    <div className="flex flex-col items-center gap-2 sm:flex-row sm:gap-4">
      <Node label={visitor} sub="SHA-256 PoW" />
      <Wire />
      <Node label={edge} sub="ML-DSA-65" accent />
      <Wire delay={1400} />
      <Node label={server} sub="reCAPTCHA ✓ · qGATE ✓" />
    </div>
  );
}
