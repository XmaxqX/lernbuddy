import { publicEnv } from "./public-env";

const TURNSTILE = "https://challenges.cloudflare.com";

/** Where the browser talks to directly while a call is running. */
const VOICE_HOSTS: Record<string, string[]> = {
  "gemini-live": ["wss://generativelanguage.googleapis.com"],
  elevenlabs: ["https://*.elevenlabs.io", "wss://*.elevenlabs.io"],
  mock: [],
};

/**
 * What a page may load and whom it may talk to. Only scripts with the nonce of
 * this one answer run, and scripts those load. So text that somebody manages to
 * smuggle into a page stays text.
 */
export function contentSecurityPolicy(nonce: string, { voiceProvider, development }: { voiceProvider: string; development: boolean }): string {
  const storage = origin(publicEnv.supabaseUrl);
  const turnstile = publicEnv.turnstileSiteKey ? [TURNSTILE] : [];
  const secure = publicEnv.appUrl.startsWith("https://");
  const policy: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...turnstile, ...(development ? ["'unsafe-eval'"] : [])],
    // Libraries for dialogs, formulas and toasts set styles from scripts.
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "blob:", "data:", storage],
    "font-src": ["'self'", "data:"],
    "media-src": ["'self'", "blob:"],
    "connect-src": ["'self'", storage, ...(VOICE_HOSTS[voiceProvider] ?? []), ...(development ? ["ws:"] : [])],
    "worker-src": ["'self'", "blob:"],
    "frame-src": turnstile.length > 0 ? turnstile : ["'none'"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
    ...(secure ? { "upgrade-insecure-requests": [] } : {}),
  };
  return Object.entries(policy)
    .map(([name, sources]) => [name, ...sources].join(" "))
    .join("; ");
}

function origin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "'self'";
  }
}
