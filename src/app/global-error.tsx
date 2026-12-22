"use client";

/** Last-resort error boundary when the root layout itself fails. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en" dir="ltr">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#070912",
          color: "#f1f5f9",
          fontFamily: "system-ui, sans-serif",
          padding: 24,
        }}
      >
        <main style={{ maxWidth: 420, textAlign: "center" }}>
          <h1 style={{ fontSize: 24, marginBottom: 8 }}>Something went wrong</h1>
          <p style={{ color: "#94a3b8", fontSize: 14, lineHeight: 1.7 }}>
            An unexpected error occurred. Please try again.
            <br />
            خطایی رخ داد. لطفاً دوباره تلاش کنید.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 20,
              padding: "10px 18px",
              borderRadius: 12,
              border: "none",
              background: "#7c3aed",
              color: "#fff",
              fontSize: 14,
              cursor: "pointer",
            }}
          >
            Try again / تلاش دوباره
          </button>
        </main>
      </body>
    </html>
  );
}
