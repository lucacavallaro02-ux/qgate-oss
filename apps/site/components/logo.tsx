export function LogoMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <circle cx="13.5" cy="13.5" r="8.3" fill="none" stroke="currentColor" strokeWidth="3.4" />
      <path d="M21.8 13.5V28.5" stroke="var(--color-copper)" strokeWidth="3.4" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 text-navy ${className}`} translate="no">
      <LogoMark className="h-7 w-7" />
      <span className="text-[1.2rem] font-semibold tracking-[-0.02em]">
        q<span className="tracking-[0.02em]">GATE</span>
      </span>
    </span>
  );
}
