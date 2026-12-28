// The real root layout (with <html>) is app/[locale]/layout.tsx, so each locale sets lang and dir.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
