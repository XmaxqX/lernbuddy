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
  onTurn(role: "student" | "tutor", text: string): void;
  /** The student interrupted: only `spoken` was really said. */
  onCorrection(spoken: string): void;
  onSpeaking(tutorSpeaking: boolean): void;
  onTool(name: string): void;
}
