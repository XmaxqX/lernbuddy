import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { requireEnv } from "../env";

/**
 * Tells our tool webhooks which call a request belongs to. ElevenLabs passes it
 * back in a header; the language model never sees it. Signed, so nobody can
 * make one up for another student.
 */
export function signSessionToken(sessionId: string, validSeconds: number): string {
  const expires = Math.floor(Date.now() / 1000) + validSeconds;
  const payload = `${sessionId}.${expires}`;
  return `${payload}.${signature(payload)}`;
}

/** The session id, or null if the token is wrong or too old. */
export function readSessionToken(token: string | null): string | null {
  const [sessionId, expires, given] = token?.split(".") ?? [];
  if (!sessionId || !expires || !given) return null;
  const expected = Buffer.from(signature(`${sessionId}.${expires}`));
  const actual = Buffer.from(given);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return Number(expires) * 1000 > Date.now() ? sessionId : null;
}

function signature(payload: string): string {
  return createHmac("sha256", requireEnv("VOICE_TOOL_SECRET")).update(`voice-session:${payload}`).digest("base64url");
}
