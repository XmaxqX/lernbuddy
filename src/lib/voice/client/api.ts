import type { LearningMode } from "../../tutor/modes";
import type { CallState, CallTurn, EndReason, RenewedAccess, VoiceConnection, VoiceUsage } from "../types";

/** Codes from the server, plus "network" for requests that got no answer. */
export type CallErrorCode =
  | "network"
  | "noCredits"
  | "openCall"
  | "callOver"
  | "superseded"
  | "stillConnected"
  | "tooFast"
  | "voiceUnavailable"
  | "notFound"
  | "unauthorized"
  | "invalid"
  | "unknown";

export type Answer<T> = ({ ok: true } & T) | { ok: false; error: CallErrorCode };

/** What only the browser knows when it talks to the voice provider directly. */
export interface ConnectionReport {
  resumeHandle?: string;
  usage?: VoiceUsage;
}

export interface BeatInput extends ConnectionReport {
  event: "open" | "beat" | "close";
  conversationId: string;
  turns: CallTurn[];
}

/** What the call screen needs from our server. An interface, so tests can play the server. */
export interface CallApi {
  beat(input: BeatInput): Promise<Answer<{ state: CallState }>>;
  reconnect(turns: CallTurn[]): Promise<Answer<{ state: CallState; connection: VoiceConnection }>>;
  renew(conversationId: string): Promise<Answer<RenewedAccess>>;
  end(reason: EndReason, turns: CallTurn[], report?: ConnectionReport & { conversationId: string }): Promise<Answer<{ state: CallState }>>;
  setMode(mode: LearningMode): Promise<Answer<object>>;
  /** Last words while the page closes. Gets no answer. */
  leave(input: BeatInput): void;
}

export async function post<T>(path: string, body: unknown): Promise<Answer<T>> {
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await response.json().catch(() => null)) as (T & { error?: CallErrorCode }) | null;
    if (response.ok && data) return { ...data, ok: true };
    return { ok: false, error: data?.error ?? "unknown" };
  } catch {
    return { ok: false, error: "network" };
  }
}

export function createCallApi(sessionId: string): CallApi {
  const base = `/api/voice/${sessionId}`;
  return {
    beat: (input) => post(`${base}/beat`, input),
    reconnect: (turns) => post(`${base}/reconnect`, { turns }),
    renew: (conversationId) => post(`${base}/renew`, { conversationId }),
    end: (reason, turns, report) => post(`${base}/end`, { reason, turns, ...report }),
    setMode: (mode) => post(`${base}/mode`, { mode }),
    leave: (input) => {
      navigator.sendBeacon(`${base}/beat`, new Blob([JSON.stringify(input)], { type: "application/json" }));
    },
  };
}
