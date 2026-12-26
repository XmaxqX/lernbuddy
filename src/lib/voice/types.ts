import type { LearningMode } from "../tutor/modes";

export type VoiceStatus = "reserved" | "active" | "paused" | "ended" | "expired" | "failed";
export type VoiceProviderId = "gemini-live" | "elevenlabs" | "mock";

/** Below this, a technical problem gives the credit back. The same number is in voice_rules() in the database. */
export const REFUND_BELOW_SECONDS = 3 * 60;

/** Why a call is over. The database decides from this whether the credit comes back. */
export const END_REASONS = [
  "student_ended",
  "tutor_ended",
  "time_limit",
  "grace_expired",
  "connection_failure",
  "provider_error",
  "never_connected",
] as const;
export type EndReason = (typeof END_REASONS)[number];

/** One spoken turn. `seq` is given once by the browser, so a repeated upload changes nothing. */
export interface CallTurn {
  seq: number;
  role: "student" | "tutor";
  text: string;
}

/** What the server says about a call. The browser only displays it. */
export interface CallState {
  id: string;
  status: VoiceStatus;
  mode: LearningMode;
  language: "de" | "en";
  remainingSeconds: number;
  /** While interrupted: how long the student can still come back. */
  resumeSeconds: number | null;
  endReason: EndReason | null;
  refunded: boolean;
}

/** All the browser needs to open one connection. Good for a single conversation, for a few minutes. */
export interface VoiceConnection {
  provider: VoiceProviderId;
  conversationId: string;
  token: string;
  /** Where the provider's servers are, if not the default. */
  region?: string;
  language: "de" | "en";
  variables: Record<string, string | number | boolean>;
  /** The first number for the turns of this connection. */
  firstSeq: number;
  /** The token runs out before the call does. After this many seconds, ask the server for the next one. */
  renewAfterSeconds?: number;
  /** Continues the provider's side of an interrupted conversation. */
  resumeHandle?: string;
  /** Proves to our own tools which call they are for, when the browser passes the tutor's requests on. */
  toolToken?: string;
}

/** The next token for the same conversation. */
export type RenewedAccess = Pick<VoiceConnection, "token" | "renewAfterSeconds">;

/** What one conversation used so far, counted by the browser. Only for the cost overview. */
export interface VoiceUsage {
  audioInSeconds: number;
  audioOutSeconds: number;
  tokens: Record<"textIn" | "textInCached" | "audioIn" | "audioInCached" | "textOut" | "audioOut", number>;
}

export function isOpen(status: VoiceStatus): boolean {
  return status === "reserved" || status === "active" || status === "paused";
}

/** Every connection of a call gets its own block of turn numbers, in order. */
export const TURNS_PER_CONNECTION = 10_000;
