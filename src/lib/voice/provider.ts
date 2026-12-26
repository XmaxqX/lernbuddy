import "server-only";

import { MissingEnvError, serverEnv } from "../env";
import type { MaterialContext, StudentContext } from "../tutor/prompt";
import type { LearningMode } from "../tutor/modes";
import { createElevenLabsProvider } from "./elevenlabs";
import { createGeminiLiveProvider } from "./gemini-live";
import { mockProvider } from "./mock";
import type { RenewedAccess, VoiceConnection, VoiceProviderId, VoiceUsage } from "./types";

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
  connectedSeconds: number;
  /** The provider's own memory of an interrupted conversation, if it gave us one. */
  resumeHandle: string | null;
}

export interface ProviderCall {
  /** Somebody is on the line, or at least the provider thinks so. */
  live: boolean;
  seconds: number;
  costUsd: number | null;
  turns: { role: "student" | "tutor"; text: string }[];
}

/**
 * A company that can hold a spoken conversation. To add one (LiveKit in the EU,
 * for example), implement this here and a matching transport in
 * components/call/transports. Credits, timing, notes and screens stay as they are.
 */
export interface VoiceProvider {
  readonly id: VoiceProviderId;
  /** Can tell us afterwards how long a call was. If not, we have to trust the browser and set limits. */
  readonly reportsCalls: boolean;
  /** Mints short-lived access for one conversation. The API key stays on the server. */
  connect(briefing: VoiceBriefing): Promise<Omit<VoiceConnection, "provider" | "language" | "firstSeq">>;
  /** The next token for a conversation that goes on, if tokens run out during a call. */
  renew?(briefing: VoiceBriefing): Promise<RenewedAccess>;
  /** What the browser measured, in USD. */
  costOf?(usage: VoiceUsage): number;
  /** What the provider recorded about a conversation. Null if it doesn't know it (yet). */
  getCall(conversationId: string): Promise<ProviderCall | null>;
  /** Hangs up from the server. Missing if the provider offers no way to do that. */
  hangUp?(conversationId: string): Promise<boolean>;
  /** Deletes the provider's copy of the conversation. */
  deleteCall(conversationId: string): Promise<void>;
}

/** False stops new calls and the sale of credits. Calls that are running go on. */
export const callsEnabled = () => serverEnv().VOICE_PROVIDER !== "off";

/** Throws if the provider isn't configured, so it is called before a credit is touched. */
export function voiceProvider(id: string = serverEnv().VOICE_PROVIDER): VoiceProvider {
  if (id === "off") throw new MissingEnvError("VOICE_PROVIDER");
  if (id === "mock") return mockProvider;
  return id === "elevenlabs" ? createElevenLabsProvider() : createGeminiLiveProvider();
}

/** USD per connected minute, used until the real cost is known. 26 December 2026. */
export const VOICE_PRICE_PER_MINUTE: Record<VoiceProviderId, number> = {
  "gemini-live": 0.06, // measured by others in an hour-long call: $3.59
  elevenlabs: 0.08, // plus the language model
  mock: 0,
};
