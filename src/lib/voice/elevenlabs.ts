import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { requireEnv, serverEnv } from "../env";
import { log } from "../log";
import { MODE_PROMPTS } from "../tutor/modes";
import { describeMaterial, describeStudent } from "../tutor/prompt";
import type { AgentVariables } from "./agent";
import { isCue } from "./cues";
import type { ProviderCall, VoiceProvider } from "./provider";
import { signSessionToken } from "./session-token";

/** Long enough for a full call plus every reconnect. */
const TOOL_TOKEN_SECONDS = 4 * 60 * 60;

export class ElevenLabsError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(`ElevenLabs answered ${status}: ${message}`);
    this.name = "ElevenLabsError";
  }
}

export function createElevenLabsProvider(): VoiceProvider {
  const apiKey = requireEnv("ELEVENLABS_API_KEY");
  const agentId = requireEnv("ELEVENLABS_AGENT_ID");
  requireEnv("VOICE_TOOL_SECRET");
  const baseUrl = serverEnv().ELEVENLABS_BASE_URL;

  async function call(path: string, init: RequestInit = {}): Promise<Response> {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { "xi-api-key": apiKey, ...init.headers },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new ElevenLabsError(response.status, (await response.text().catch(() => "")).slice(0, 300));
    return response;
  }

  return {
    id: "elevenlabs",

    async connect(briefing) {
      const response = await call(`/v1/convai/conversation/token?${new URLSearchParams({ agent_id: agentId })}`);
      const { token, conversation_id } = tokenSchema.parse(await response.json());
      const { name, instructions } = MODE_PROMPTS[briefing.mode];
      const variables: AgentVariables = {
        greeting: briefing.greeting,
        language: briefing.language === "de" ? "German" : "English",
        mode_name: name,
        mode_instructions: instructions,
        student: describeStudent({ ...briefing.student, language: briefing.language }),
        knowledge_profile: briefing.student.knowledgeSummary || "Nothing yet. This is one of the first sessions.",
        material: [briefing.topic ? `Topic for this call: ${briefing.topic}` : null, describeMaterial(briefing.material, true)]
          .filter(Boolean)
          .join("\n"),
        earlier_in_this_call: briefing.earlier || "Nothing, the call has just started.",
        remaining_minutes: Math.max(1, Math.round(briefing.remainingSeconds / 60)),
        secret__session_token: signSessionToken(briefing.sessionId, TOOL_TOKEN_SECONDS),
      };
      return { conversationId: conversation_id, token, variables, region: regionOf(baseUrl) };
    },

    async getCall(conversationId) {
      try {
        const response = await call(`/v1/convai/conversations/${encodeURIComponent(conversationId)}`);
        return readConversation(conversationSchema.parse(await response.json()));
      } catch (error) {
        if (error instanceof ElevenLabsError && error.status === 404) return null;
        throw error;
      }
    },

    ...(serverEnv().ELEVENLABS_MONITORING
      ? {
          hangUp: (conversationId: string) =>
            sendEndCall(`${baseUrl.replace(/^http/, "ws")}/v1/convai/conversations/${encodeURIComponent(conversationId)}/monitor`, apiKey),
        }
      : {}),

    async deleteCall(conversationId) {
      await call(`/v1/convai/conversations/${encodeURIComponent(conversationId)}`, { method: "DELETE" }).catch((error: unknown) => {
        if (!(error instanceof ElevenLabsError && error.status === 404)) throw error;
      });
    },
  };
}

/** https://api.eu.residency.elevenlabs.io -> "eu-residency", the name the browser SDK uses. */
function regionOf(baseUrl: string): string | undefined {
  const match = /^https:\/\/api\.([a-z]+)\.residency\./.exec(baseUrl);
  return match ? `${match[1]}-residency` : undefined;
}

/** Needs real-time monitoring, which ElevenLabs offers on enterprise plans. */
function sendEndCall(url: string, apiKey: string): Promise<boolean> {
  return new Promise((resolve) => {
    // Node's WebSocket takes headers; the DOM type doesn't know about that.
    const socket = new WebSocket(url, { headers: { "xi-api-key": apiKey } } as unknown as string[]);
    const finish = (done: boolean) => {
      clearTimeout(timer);
      socket.close();
      resolve(done);
    };
    const timer = setTimeout(() => finish(false), 5000);
    socket.addEventListener("open", () => {
      socket.send(JSON.stringify({ command_type: "end_call" }));
      setTimeout(() => finish(true), 300);
    });
    socket.addEventListener("error", () => finish(false));
  });
}

const tokenSchema = z.object({ token: z.string().min(1), conversation_id: z.string().min(1) });

const conversationSchema = z.object({
  conversation_id: z.string(),
  status: z.string().optional(),
  transcript: z.array(z.object({ role: z.string(), message: z.string().nullish() })).default([]),
  metadata: z
    .object({
      call_duration_secs: z.number().nullish(),
      cost_fiat: z.number().nullish(),
      termination_reason: z.string().nullish(),
    })
    .partial()
    .default({}),
});

function readConversation(conversation: z.output<typeof conversationSchema>): ProviderCall {
  return {
    // "initiated" only means that a token was handed out.
    live: conversation.status === "in-progress",
    seconds: Math.round(conversation.metadata.call_duration_secs ?? 0),
    costUsd: conversation.metadata.cost_fiat ?? null,
    turns: conversation.transcript.flatMap((turn) => {
      const text = turn.message?.trim();
      return text && !isCue(text) ? [{ role: turn.role === "user" ? ("student" as const) : ("tutor" as const), text }] : [];
    }),
  };
}

const SIGNATURE_TOLERANCE_SECONDS = 30 * 60;

/** Checks the "ElevenLabs-Signature: t=…,v0=…" header against the raw body. */
export function isSignedByElevenLabs(rawBody: string, header: string | null, secret: string, nowSeconds = Date.now() / 1000): boolean {
  const parts = Object.fromEntries((header ?? "").split(",").map((part) => part.trim().split("=", 2)));
  const timestamp = Number(parts.t);
  if (!Number.isFinite(timestamp) || !parts.v0) return false;
  if (Math.abs(nowSeconds - timestamp) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${parts.t}.${rawBody}`).digest("hex"));
  const given = Buffer.from(parts.v0);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const webhookSchema = z.object({ type: z.string(), data: z.unknown() });

/** The finished conversation in a post-call webhook, or null for events we don't use. */
export function readPostCallWebhook(rawBody: string): { conversationId: string; call: ProviderCall } | null {
  const event = webhookSchema.parse(JSON.parse(rawBody));
  if (event.type !== "post_call_transcription") return null;
  const conversation = conversationSchema.safeParse(event.data);
  if (!conversation.success) {
    log.warn("voice.webhook_unreadable", { error: conversation.error });
    return null;
  }
  return { conversationId: conversation.data.conversation_id, call: { ...readConversation(conversation.data), live: false } };
}
