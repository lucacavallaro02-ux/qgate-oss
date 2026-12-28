import type { Metadata } from "next";
import { LocaleRedirect } from "@/components/locale-redirect";
import { BASE_PATH } from "@/lib/site";

export const metadata: Metadata = { title: "qGATE", robots: { index: false, follow: true } };

// A static host has no middleware: "/" picks the language in the browser and redirects (English fallback).
export default function RootPage() {
  return (
    <html lang="en">
      <body style={{ background: "#f5f1e8", color: "#0d0d0d", fontFamily: "system-ui, sans-serif" }}>
        <LocaleRedirect />
        <p style={{ padding: "2rem" }}>
          <a href={`${BASE_PATH}/en/`}>qGATE: continue in English</a>
        </p>
      </body>
    </html>
  );
}
