import { ImageResponse } from "next/og";

export const alt = "WatchRoom — Watch together, in sync";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Static social share image. Uses built-in fonts only (no external requests). */
export default function OpengraphImage(): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px",
          background:
            "radial-gradient(circle at 20% 10%, #4c1d95 0%, #0b0f1f 55%, #05070f 100%)",
          color: "#f8fafc",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 16,
              background: "linear-gradient(135deg, #8b5cf6, #d946ef, #22d3ee)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 30,
              fontWeight: 700,
            }}
          >
            W
          </div>
          <div style={{ fontSize: 34, fontWeight: 700 }}>WatchRoom</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 72, fontWeight: 800, lineHeight: 1.05 }}>
            Watch together,
          </div>
          <div style={{ fontSize: 72, fontWeight: 800, lineHeight: 1.05, color: "#c4b5fd" }}>
            perfectly in sync.
          </div>
          <div style={{ fontSize: 28, color: "#cbd5e1", marginTop: 8 }}>
            Private rooms · Synced playback · Live chat · Voice &amp; video calls
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, color: "#94a3b8" }}>
          <span>No sign-up · Persian &amp; English</span>
          <span>watchroom · private by design</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
