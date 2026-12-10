"use client";

// Replaces the root layout when it crashes, so it must render <html> and <body>.
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          display: "flex",
          minHeight: "100vh",
          alignItems: "center",
          justifyContent: "center",
          background: "#f8fafc",
          margin: 0,
        }}
      >
        <main role="alert" style={{ maxWidth: 480, padding: 24 }}>
          <h1 style={{ fontSize: 20, margin: 0, color: "#101d36" }}>
            Something went wrong
          </h1>
          <p style={{ color: "#64748b", lineHeight: 1.6 }}>
            An unexpected error occurred. Please try again.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              height: 40,
              padding: "0 16px",
              border: 0,
              borderRadius: 10,
              background: "#c9a961",
              color: "#fff",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
