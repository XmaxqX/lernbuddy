import "server-only";

import { randomUUID } from "node:crypto";

import { z } from "zod";

import { requireEnv, serverEnv } from "../env";
import { AGENT_TOOLS, describeCall, END_CALL_TOOL, fillPrompt, GEMINI_PROMPT } from "./agent";
import { geminiCost, geminiSetup, lockedFields } from "./gemini-setup";
import type { VoiceBriefing, VoiceProvider } from "./provider";
import { signSessionToken } from "./session-token";
import { REFUND_BELOW_SECONDS } from "./types";

const TOKENS_URL = "https://generativelanguage.googleapis.com/v1beta/auth_tokens";
/** From handing out a token to the open line. The call screen gives up after 45 seconds. */
const CONNECT_WITHIN_SECONDS = 60;
/** For the goodbye, and for changing to the next token. */
const MARGIN_SECONDS = 90;
/** Reconnects and pauses included, see voice_rules() in the database. */
const TOOL_TOKEN_SECONDS = 4 * 60 * 60;

/**
 * Gemini Live. The browser talks to Google directly, with a token that is good
 * for this one conversation and has the prompt, the tools and the model locked in.
 *
 * Google can't tell us how long a conversation really was, and we can't hang up
 * from here. So the lifetime of the token is the limit: after it, Google refuses
 * every message. As long as the credit could still come back, a token lasts only
 * a few minutes. Otherwise a modified browser could talk for an hour, claim that
 * it never got through and get the credit back.
 */
export function createGeminiLiveProvider(): VoiceProvider {
  const apiKey = requireEnv("GEMINI_API_KEY");
  requireEnv("VOICE_TOOL_SECRET");
  const { GEMINI_LIVE_VOICE: voice, GEMINI_LIVE_CONTEXT_TOKENS: contextTokens } = serverEnv();

  async function mint(briefing: VoiceBriefing) {
    const untilSettled = REFUND_BELOW_SECONDS - briefing.connectedSeconds;
    const talk = untilSettled > 0 ? Math.min(untilSettled, briefing.remainingSeconds) : briefing.remainingSeconds;
    const setup = geminiSetup({
      instructions: fillPrompt(GEMINI_PROMPT, describeCall(briefing)),
      tools: [...AGENT_TOOLS, END_CALL_TOOL],
      voice,
      contextTokens,
    });
    const now = Date.now();
    const at = (seconds: number) => new Date(now + seconds * 1000).toISOString();
    const response = await fetch(TOKENS_URL, {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        uses: 1, // reconnecting to the same conversation doesn't count
        newSessionExpireTime: at(CONNECT_WITHIN_SECONDS),
        expireTime: at(Math.ceil(talk) + CONNECT_WITHIN_SECONDS + MARGIN_SECONDS),
        bidiGenerateContentSetup: setup,
        fieldMask: lockedFields(setup),
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Gemini answered ${response.status}: ${(await response.text().catch(() => "")).slice(0, 300)}`);
    const { name: token } = z.object({ name: z.string().min(1) }).parse(await response.json());
    return { token, renewAfterSeconds: talk < briefing.remainingSeconds ? Math.ceil(talk) + 2 : undefined };
  }

  return {
    id: "gemini-live",
    reportsCalls: false,

    async connect(briefing) {
      return {
        ...(await mint(briefing)),
        conversationId: `gemini_${randomUUID()}`,
        resumeHandle: briefing.resumeHandle ?? undefined,
        toolToken: signSessionToken(briefing.sessionId, TOOL_TOKEN_SECONDS),
        variables: { greeting: briefing.greeting },
      };
    },

    renew: mint,
    costOf: geminiCost,

    // Google keeps no record we could ask for or would have to delete.
    async getCall() {
      return null;
    },
    async deleteCall() {},
  };
}
