import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// For every answer. Pages get a stricter Content-Security-Policy with a fresh
// nonce on top, see src/proxy.ts and src/lib/security-headers.ts.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: "Permissions-Policy", value: "microphone=(self), camera=(self), geolocation=(), payment=(), usb=()" },
  // Browsers ignore this without https. Two years, only for this address and not for its subdomains.
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

const textRecognition = [
  "./node_modules/@tesseract.js-data/*/4.0.0_best_int/*",
  "./node_modules/tesseract.js/src/**",
  "./node_modules/tesseract.js-core/tesseract-core*lstm*",
];

const nextConfig: NextConfig = {
  // Every signed-in page depends on the student's cookies (session, language,
  // time zone), so there is no static shell to prerender. Classic dynamic
  // rendering also unmounts the call screen on navigation, which the voice
  // lifecycle relies on. Revisit when Next.js makes cache components mandatory.
  cacheComponents: false,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Parsers that ship WASM or read files relative to their own folder.
  serverExternalPackages: ["@napi-rs/canvas", "heic-convert", "libheif-js", "mammoth", "tesseract.js", "unpdf"],
  // Files that are only opened while the app runs, so the build can't know about them.
  outputFileTracingIncludes: {
    // Documents: text recognition, and drawing the pages of a PDF.
    "/api/documents/**": [...textRecognition, "./node_modules/@napi-rs/canvas*/**"],
    "/api/cron/**": [...textRecognition, "./node_modules/@napi-rs/canvas*/**"],
    // Chat: a photo is read here when no model that can see is available.
    "/api/chat": textRecognition,
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async redirects() {
    return [{ source: "/privacy", destination: "/datenschutz", permanent: true }];
  },
};

export default createNextIntlPlugin("./src/i18n/request.ts")(nextConfig);
