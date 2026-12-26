import "server-only";

import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import type { LanguageModel } from "ai";

import { MissingEnvError, requireEnv, type ServerEnv, serverEnv } from "../env";
import { log } from "../log";
import { createFreeRouter, listRoutes } from "./free-router";
import { createMockModel } from "./mock-model";
import { DEFAULT_MODELS } from "./models";
import { spentToday } from "./usage";

/** The one place that knows which company answers. Add a provider here and in models.ts. */
export interface TutorAi {
  provider: string;
  /** Streams answers to the student. Must read images. */
  chat: { id: string; model: LanguageModel; /** Longer prompts are shortened. Free plans allow few tokens a minute. */ maxPromptTokens?: number };
  /** Structured notes, summaries, transcribing photos and scanned PDFs. */
  fast: { id: string; model: LanguageModel };
}

let cached: TutorAi | undefined;

export function tutorAi(): TutorAi {
  cached ??= create();
  return cached;
}

function create(): TutorAi {
  const env = serverEnv();
  const provider = env.AI_PROVIDER;
  const chatId = env.AI_CHAT_MODEL ?? DEFAULT_MODELS[provider].chat;
  const fastId = env.AI_FAST_MODEL ?? DEFAULT_MODELS[provider].fast;
  const build = modelFactory(provider);
  return {
    provider,
    chat: { id: chatId, model: build(chatId), maxPromptTokens: provider === "free-router" ? 5000 : undefined },
    fast: { id: fastId, model: build(fastId) },
  };
}

function modelFactory(provider: ServerEnv["AI_PROVIDER"]): (id: string) => LanguageModel {
  switch (provider) {
    case "free-router": {
      const env = serverEnv();
      const routes = listRoutes(env);
      if (routes.length === 0) throw new MissingEnvError(env.EU_MINOR_SAFE ? "MISTRAL_API_KEY" : "GROQ_API_KEY");
      const router = createFreeRouter({ routes, mayPay, readPhoto });
      return () => router;
    }
    case "gemini":
      return createGoogle({ apiKey: requireEnv("GEMINI_API_KEY") });
    case "anthropic":
      return createAnthropic({ apiKey: requireEnv("ANTHROPIC_API_KEY") });
    case "mock":
      return createMockModel;
  }
}

/** Paid models only answer until the daily limit is reached. */
async function mayPay(): Promise<boolean> {
  const limit = serverEnv().PAID_FALLBACK_DAILY_USD;
  if ((await spentToday()) < limit) return true;
  log.warn("ai.paid_limit_reached", { limitUsd: limit });
  return false;
}

async function readPhoto(jpeg: Uint8Array): Promise<string> {
  const { readPrint } = await import("../documents/ocr");
  return (await readPrint(jpeg)).text;
}
