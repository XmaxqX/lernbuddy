import type { RenewedAccess, VoiceUsage } from "../types";

/** The line to the tutor while a call is connected, whoever provides the voice. */
export interface VoiceTransport {
  /** Gives the tutor background information. It doesn't answer. */
  inform(text: string): void;
  /** Makes the tutor say something about it now. */
  prompt(text: string): void;
  /** How loud both sides are right now, 0 to 1. */
  levels(): { student: number; tutor: number };
}

/**
 * goodbye = the tutor hung up after saying goodbye
 * hung_up = the provider closed the call, for example after a long silence
 * lost    = the connection broke
 */
export type CloseReason = "goodbye" | "hung_up" | "lost";

/** What a transport reports. */
export interface TransportEvents {
  onOpen(transport: VoiceTransport): void;
  onClosed(reason: CloseReason): void;
  /** Never got through. */
  onFailed(): void;
  /** A new turn. An empty text keeps the student's place until the words arrive. */
  onTurn(role: "student" | "tutor", text: string): void;
  /** The whole text of the last turn of this role: it got longer, or only a part of it was really said. */
  onCorrection(text: string, role?: "student" | "tutor"): void;
  onSpeaking(tutorSpeaking: boolean): void;
  onTool(name: string): void;
  /** For providers the browser talks to directly. Goes to the server with the next heartbeat. */
  onReport(report: { resumeHandle?: string; usage?: VoiceUsage }): void;
  /** Asks our server for the next token. Null if that didn't work this time. */
  renew(): Promise<RenewedAccess | null>;
}
