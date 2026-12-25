import "server-only";

import { serverEnv } from "../env";
import type { MaterialContext, StudentContext } from "../tutor/prompt";
import type { LearningMode } from "../tutor/modes";
import { createElevenLabsProvider } from "./elevenlabs";
import { mockProvider } from "./mock";
import type { VoiceConnection, VoiceProviderId } from "./types";

/** What a tutor needs to know to pick up the phone. Independent of who provides the voice. */
export interface VoiceBriefing {
  sessionId: string;
  greeting: string;
  language: "de" | "en";
  mode: LearningMode;
  student: StudentContext;
  topic: string | null;
  material: MaterialContext;
  /** After a dropped connection: what was said so far. */
  earlier: string;
  remainingSeconds: number;
}

export interface ProviderCall {
  /** Somebody is on the line, or at least the provider thinks so. */
  live: boolean;
  seconds: number;
  costUsd: number | null;
  turns: { role: "student" | "tutor"; text: string }[];
}

/**
 * A company that can hold a spoken conversation. To add one (Gemini Live, for
 * example), implement this here and a matching transport in
 * components/call/transports. Credits, timing, notes and screens stay as they are.
 */
export interface VoiceProvider {
  readonly id: VoiceProviderId;
  /** Mints short-lived access for one conversation. The API key stays on the server. */
  connect(briefing: VoiceBriefing): Promise<Pick<VoiceConnection, "conversationId" | "token" | "variables" | "region">>;
  /** What the provider recorded about a conversation. Null if it doesn't know it (yet). */
  getCall(conversationId: string): Promise<ProviderCall | null>;
  /** Hangs up from the server. Missing if the provider offers no way to do that. */
  hangUp?(conversationId: string): Promise<boolean>;
  /** Deletes the provider's copy of the conversation. */
  deleteCall(conversationId: string): Promise<void>;
}

/** Throws if the provider isn't configured, so it is called before a credit is touched. */
export function voiceProvider(id: string = serverEnv().VOICE_PROVIDER): VoiceProvider {
  return id === "mock" ? mockProvider : createElevenLabsProvider();
}

/** USD per connected minute, used until the provider reports the real cost. 25 December 2026. */
export const VOICE_PRICE_PER_MINUTE: Record<VoiceProviderId, number> = {
  elevenlabs: 0.08, // plus the language model
  mock: 0,
};
