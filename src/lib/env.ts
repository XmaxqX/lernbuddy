import "server-only";

import { z } from "zod";

/** Treats `KEY=` in an env file as "not set". */
const optional = z.preprocess((v) => (v === "" ? undefined : v), z.string().trim().optional());
const flag = z.preprocess((v) => v === "true" || v === "1", z.boolean());

const schema = z.object({
  SUPABASE_SECRET_KEY: optional,

  AI_PROVIDER: z.preprocess((v) => v || undefined, z.enum(["free-router", "gemini", "anthropic", "mock"]).default("free-router")),
  AI_CHAT_MODEL: optional,
  AI_FAST_MODEL: optional,
  GEMINI_API_KEY: optional,
  ANTHROPIC_API_KEY: optional,

  // free-router, see lib/ai/free-router.ts
  GROQ_API_KEY: optional,
  GROQ_PLAN: z.preprocess((v) => v || undefined, z.enum(["free", "developer"]).default("free")),
  CEREBRAS_API_KEY: optional,
  CLOUDFLARE_ACCOUNT_ID: optional,
  CLOUDFLARE_API_TOKEN: optional,
  PAID_FALLBACK_ENABLED: flag,
  PAID_FALLBACK_PROVIDER: z.preprocess((v) => v || undefined, z.enum(["gemini", "mistral"]).default("gemini")),
  PAID_FALLBACK_DAILY_USD: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().min(0).default(1)),
  EU_MINOR_SAFE: flag,

  EMBEDDING_PROVIDER: z.preprocess((v) => v || undefined, z.enum(["gemini", "mistral", "mock"]).default("gemini")),
  MISTRAL_API_KEY: optional,

  VOICE_PROVIDER: z.preprocess((v) => v || undefined, z.enum(["gemini-live", "elevenlabs", "mock", "off"]).default("gemini-live")),
  GEMINI_LIVE_VOICE: z.preprocess((v) => v || undefined, z.string().trim().default("Kore")),
  GEMINI_LIVE_CONTEXT_TOKENS: z.preprocess((v) => v || undefined, z.coerce.number().int().min(8_000).max(100_000).default(16_000)),
  ELEVENLABS_API_KEY: optional,
  ELEVENLABS_AGENT_ID: optional,
  ELEVENLABS_WEBHOOK_SECRET: optional,
  ELEVENLABS_BASE_URL: z.preprocess(
    (v) => v || undefined,
    z.url().default("https://api.elevenlabs.io").transform((url) => url.replace(/\/$/, "")),
  ),
  ELEVENLABS_MONITORING: flag,
  VOICE_TOOL_SECRET: optional,
  VOICE_SESSION_SECONDS: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().min(60).max(3600).default(3600)),

  STRIPE_SECRET_KEY: optional,
  STRIPE_WEBHOOK_SECRET: optional,
  STRIPE_AUTOMATIC_TAX: flag,

  TURNSTILE_SECRET_KEY: optional,

  SMTP_URL: optional,
  MAIL_FROM: optional,

  HOSTING_PROVIDER: optional,

  CRON_SECRET: optional,
  ADMIN_EMAILS: optional,
  CREDITS_STUB_PURCHASES: flag,
  CHAT_DAILY_LIMIT: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().min(0).default(300)),
  UPLOAD_DAILY_LIMIT: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().min(0).default(50)),
});

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | undefined;

/** Parsed on first use, so a missing key breaks the feature that needs it and not the whole app. */
export function serverEnv(): ServerEnv {
  cached ??= schema.parse(process.env);
  return cached;
}

export class MissingEnvError extends Error {
  constructor(readonly variable: string) {
    super(`${variable} is not set. See .env.example.`);
    this.name = "MissingEnvError";
  }
}

export function requireEnv<K extends keyof ServerEnv>(name: K): NonNullable<ServerEnv[K]> {
  const value = serverEnv()[name];
  if (value === undefined || value === null || value === "") throw new MissingEnvError(name);
  return value as NonNullable<ServerEnv[K]>;
}
