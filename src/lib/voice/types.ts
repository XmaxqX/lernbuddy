import type { LearningMode } from "../tutor/modes";

export type VoiceStatus = "reserved" | "active" | "paused" | "ended" | "expired" | "failed";
export type VoiceProviderId = "elevenlabs" | "mock";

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
}

export function isOpen(status: VoiceStatus): boolean {
  return status === "reserved" || status === "active" || status === "paused";
}

/** Every connection of a call gets its own block of turn numbers, in order. */
export const TURNS_PER_CONNECTION = 10_000;
