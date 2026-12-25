"use client";

import { useEffect } from "react";

/** Only when even the root layout fails, so without translations, styles or fonts to rely on. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <html lang="de">
      <body style={{ fontFamily: "system-ui, sans-serif", color: "#1a2350", padding: "4rem 1rem", maxWidth: "28rem", margin: "0 auto" }}>
        <title>Lernbuddy</title>
        <h1 style={{ fontSize: "1.75rem" }}>Lernbuddy ist gerade nicht erreichbar</h1>
        <p style={{ lineHeight: 1.6 }}>
          Versuche es in ein paar Minuten nochmal. <span lang="en">Lernbuddy is unavailable right now. Try again in a few minutes.</span>
        </p>
        <button
          type="button"
          onClick={retry}
          style={{ minHeight: "2.75rem", padding: "0 1.25rem", border: 0, borderRadius: "0.5rem", background: "#2a43c6", color: "#fff", font: "inherit" }}
        >
          Nochmal versuchen
        </button>
      </body>
    </html>
  );
}
