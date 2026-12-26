import type { ServerEnv } from "../env";

/**
 * chat = talks to the student. fast = background work: notes, summaries, reading photos.
 * Override with AI_CHAT_MODEL and AI_FAST_MODEL.
 */
export const DEFAULT_MODELS: Record<ServerEnv["AI_PROVIDER"], { chat: string; fast: string }> = {
  // The router picks the model itself, see free-router.ts.
  "free-router": { chat: "free-router", fast: "free-router" },
  gemini: { chat: "gemini-3.8-flash", fast: "gemini-3.5-flash-lite" },
  anthropic: { chat: "claude-haiku-5-5", fast: "claude-haiku-5-5" },
  mock: { chat: "mock-tutor", fast: "mock-tutor" },
};

export const EMBEDDING_MODELS: Record<ServerEnv["EMBEDDING_PROVIDER"], string> = {
  gemini: "gemini-embedding-2",
  mistral: "mistral-embed",
  mock: "mock-embedding",
};

/** Both real embedding models deliver this size, so they can share one column. */
export const EMBEDDING_DIMENSIONS = 1024;

/**
 * USD per million tokens, list prices as of 26 December 2026. Only used for the
 * cost overview on the admin page. Unknown models count as 0 and show up there.
 */
export const TOKEN_PRICES: Record<string, { input: number; output: number }> = {
  "gemini-3.8-flash": { input: 1.5, output: 7.5 }, // half of that until 31 December 2026
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  // Groq, Developer plan. Free of charge on the free plan.
  "openai/gpt-oss-120b": { input: 0.33, output: 0.71 },
  "openai/gpt-oss-20b": { input: 0.17, output: 0.36 },
  "qwen/qwen3.8-27b": { input: 0.8, output: 4 },
  // Cerebras. Uses up the trial credit first.
  "gpt-oss-120b": { input: 0.35, output: 0.75 },
  "mistral-small-latest": { input: 0.15, output: 0.6 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 }, // requests up to 100k tokens
  "claude-sonnet-5-6": { input: 2, output: 10 },
  "gemini-embedding-2": { input: 0.2, output: 0 },
  "mistral-embed": { input: 0.1, output: 0 },
};

/** Providers whose bill stays at zero, whatever the model costs elsewhere. */
export function isFreePlan(provider: string, env: Pick<ServerEnv, "GROQ_PLAN">): boolean {
  return provider === "cloudflare" || (provider === "groq" && env.GROQ_PLAN === "free");
}

export function estimateTokenCost(model: string, inputTokens: number, outputTokens: number): number {
  const price = TOKEN_PRICES[model];
  if (!price) return 0;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}
