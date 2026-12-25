import type { CallState, VoiceConnection } from "@/lib/voice/types";

/** Hands a freshly opened call from the page before to the call screen, without a round trip. */
let pending: { state: CallState; connection: VoiceConnection } | null = null;

export function handOverCall(call: { state: CallState; connection: VoiceConnection }) {
  pending = call;
}

export function takeOverCall(sessionId: string) {
  return pending?.state.id === sessionId ? pending : null;
}

export function forgetCall() {
  pending = null;
}
