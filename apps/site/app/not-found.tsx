import Link from "next/link";

export default function NotFound() {
  return (
    <html lang="en">
      <body
        style={{
          background: "#f5f1e8",
          fontFamily: "system-ui, sans-serif",
          display: "grid",
          placeItems: "center",
          minHeight: "100dvh",
          margin: 0,
        }}
      >
        <main style={{ textAlign: "center" }}>
          <h1 style={{ color: "#0b1b3f", fontWeight: 600 }}>Page not found</h1>
          <Link href="/" style={{ color: "#0b1b3f" }}>
            Go to the home page
          </Link>
        </main>
      </body>
    </html>
  );
}
