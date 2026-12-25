import "server-only";

import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import type { LanguageModel } from "ai";

import { requireEnv, serverEnv } from "../env";
import { createMockModel } from "./mock-model";
import { DEFAULT_MODELS } from "./models";

/** The one place that knows which company answers. Add a provider here and in models.ts. */
export interface TutorAi {
  provider: string;
  /** Streams answers to the student. Must read images. */
  chat: { id: string; model: LanguageModel };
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
    chat: { id: chatId, model: build(chatId) },
    fast: { id: fastId, model: build(fastId) },
  };
}

function modelFactory(provider: "gemini" | "anthropic" | "mock"): (id: string) => LanguageModel {
  switch (provider) {
    case "gemini":
      return createGoogle({ apiKey: requireEnv("GEMINI_API_KEY") });
    case "anthropic":
      return createAnthropic({ apiKey: requireEnv("ANTHROPIC_API_KEY") });
    case "mock":
      return createMockModel;
  }
}
