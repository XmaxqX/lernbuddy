import "server-only";

import { z } from "zod";

/** Treats `KEY=` in an env file as "not set". */
const optional = z.preprocess((v) => (v === "" ? undefined : v), z.string().trim().optional());
const flag = z.preprocess((v) => v === "true" || v === "1", z.boolean());

const schema = z.object({
  SUPABASE_SECRET_KEY: optional,

  AI_PROVIDER: z.preprocess((v) => v || undefined, z.enum(["gemini", "anthropic", "mock"]).default("gemini")),
  AI_CHAT_MODEL: optional,
  AI_FAST_MODEL: optional,
  GEMINI_API_KEY: optional,
  ANTHROPIC_API_KEY: optional,

  EMBEDDING_PROVIDER: z.preprocess((v) => v || undefined, z.enum(["gemini", "mistral", "mock"]).default("gemini")),
  MISTRAL_API_KEY: optional,

  VOICE_PROVIDER: z.preprocess((v) => v || undefined, z.enum(["elevenlabs", "mock"]).default("elevenlabs")),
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
