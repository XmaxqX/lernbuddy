import path from "node:path";
import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, "../src");
const shim = (name: string) => path.join(here, "shims", name);

/** Modules of the app that need a server, and what stands in for them in the browser. */
const REPLACED: Record<string, string> = {
  "lib/supabase/server.ts": path.join(here, "server/client.ts"),
  "lib/supabase/admin.ts": path.join(here, "server/client.ts"),
  "lib/supabase/browser.ts": path.join(here, "server/client.ts"),
  "lib/ai/mock-model.ts": path.join(here, "server/tutor.ts"),
  "lib/billing/enabled.ts": shim("billing.ts"),
  "lib/billing/stripe.ts": shim("stripe.ts"),
  "lib/documents/client-pdf.ts": shim("client-pdf.ts"),
  "lib/documents/docx.ts": shim("docx.ts"),
  "lib/documents/first-bytes.ts": shim("first-bytes.ts"),
  "lib/documents/image.ts": shim("image.ts"),
  "lib/documents/ocr.ts": shim("ocr.ts"),
  "lib/documents/render.ts": shim("render.ts"),
  "lib/documents/vision.ts": shim("vision.ts"),
  "lib/legal/imprint.ts": shim("imprint.ts"),
  "lib/legal/privacy.ts": shim("privacy.ts"),
  "lib/legal/processors.ts": shim("empty-processors.ts"),
  "lib/log.ts": shim("log.ts"),
  "lib/mail.ts": shim("mail.ts"),
  "lib/upload.ts": shim("upload.ts"),
  "components/call/microphone.ts": shim("microphone.ts"),
};

/** By file and not by name, because the app imports some of them with a relative path. */
function replaceServerModules(): Plugin {
  const replaced = new Map(Object.entries(REPLACED).map(([from, to]) => [path.join(src, from), to]));
  return {
    name: "lernbuddy-demo",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (!importer || !/^[./]/.test(source)) return null; // "@/…" is a full path by now
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      const target = resolved && replaced.get(resolved.id);
      // A stand-in may still use the original.
      return target && importer !== target ? target : null;
    },
    transform(code, id) {
      // Every browser that can run the demo reads woff2.
      if (id.endsWith(".css")) return code.replace(/,\s*url\([^)]*\.(?:woff|ttf)\)\s*format\([^)]*\)/g, "");
      // There is no server to load a fresh page from.
      return id.includes("/src/components/settings/") ? code.replaceAll("window.location.assign(", "globalThis.demoNavigate(") : null;
    },
  };
}

const env = {
  AI_PROVIDER: "mock",
  EMBEDDING_PROVIDER: "mock",
  VOICE_PROVIDER: "mock",
  CREDITS_STUB_PURCHASES: "true",
  CHAT_DAILY_LIMIT: "0",
  UPLOAD_DAILY_LIMIT: "0",
  ADMIN_EMAILS: "mia@lernbuddy.demo",
};

export default defineConfig({
  root: here,
  // Relative, so that it works at any address, such as user.github.io/lernbuddy/.
  base: "./",
  publicDir: "public",
  resolve: {
    alias: [
      { find: "server-only", replacement: shim("empty.ts") },
      { find: /^@elevenlabs\/react$/, replacement: shim("empty.ts") },
      { find: /^@ai-sdk\/(google|anthropic|mistral)$/, replacement: shim("no-provider.ts") },
      { find: "node:crypto", replacement: shim("crypto.ts") },
      { find: "next/link", replacement: shim("link.tsx") },
      { find: "next/navigation", replacement: shim("navigation.ts") },
      { find: "next/headers", replacement: shim("headers.ts") },
      { find: "next/server", replacement: shim("next-server.ts") },
      { find: "next/cache", replacement: shim("cache.ts") },
      { find: "next/dynamic", replacement: shim("dynamic.tsx") },
      { find: "next-intl/server", replacement: shim("intl-server.ts") },
      { find: "@", replacement: src },
    ],
  },
  define: {
    // Set by GitHub Actions, for the link to the code.
    __REPOSITORY__: JSON.stringify(process.env.GITHUB_REPOSITORY ? `https://github.com/${process.env.GITHUB_REPOSITORY}` : ""),
    "process.env.NEXT_PUBLIC_APP_URL": JSON.stringify("https://demo.invalid"),
    "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify("https://supabase.invalid"),
    "process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": JSON.stringify("demo"),
    "process.env.NEXT_PUBLIC_MIN_AGE": JSON.stringify("18"),
    "process.env.NEXT_PUBLIC_OPERATOR": JSON.stringify("Lernbuddy (Demo)"),
    "process.env.NEXT_PUBLIC_OPERATOR_ADDRESS": JSON.stringify("nur eine Demo / only a demo"),
    "process.env.NEXT_PUBLIC_CONTACT_EMAIL": JSON.stringify("demo@example.com"),
    "process.env.NODE_ENV": JSON.stringify("production"),
    "process.env": JSON.stringify(env),
  },
  plugins: [replaceServerModules(), tailwindcss()],
  build: {
    outDir: path.resolve(here, "../demo-dist"),
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 4000,
  },
});
