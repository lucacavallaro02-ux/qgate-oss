"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { IconCheck, IconCopy } from "./icons";

export function CopyButton({ value, label }: { value: string; label?: string }) {
  const t = useTranslations("common");
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } catch {
          /* clipboard blocked: the value stays selectable */
        }
      }}
      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-navy transition-colors hover:bg-sand"
      aria-label={label ? `${t("copy")}: ${label}` : t("copy")}
    >
      {done ? <IconCheck className="h-4 w-4 text-ok" /> : <IconCopy className="h-4 w-4" />}
      <span aria-live="polite">{done ? t("copied") : t("copy")}</span>
    </button>
  );
}
