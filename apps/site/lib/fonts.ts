import { Geist, Geist_Mono, IBM_Plex_Sans, Noto_Sans_Arabic, Noto_Sans_Devanagari } from "next/font/google";

// next/font downloads these at build time and serves them from our own origin (no Google request at runtime).
export const geist = Geist({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--font-geist", display: "swap" });
export const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
  preload: false,
});
// Headings: IBM Plex Sans, a sober engineering grotesk (Latin, Cyrillic, Greek cover 18 of the 22 locales).
export const display = IBM_Plex_Sans({
  subsets: ["latin", "latin-ext", "cyrillic", "greek"],
  weight: ["500", "600"],
  variable: "--font-heading",
  display: "swap",
});
// Script fonts: declared with unicode-range, never preloaded, so other languages download nothing.
export const arabic = Noto_Sans_Arabic({
  subsets: ["arabic"],
  variable: "--font-script",
  display: "swap",
  preload: false,
});
export const devanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  variable: "--font-script",
  display: "swap",
  preload: false,
});
