import { createHmac } from "node:crypto";

import { beforeAll, describe, expect, it, vi } from "vitest";

import { LEARNING_MODES } from "@/lib/tutor/modes";
import { AGENT_MAX_SECONDS, AGENT_TOOLS, AGENT_VARIABLES, agentRequest, toolRequest, VOICE_PROMPT } from "@/lib/voice/agent";
import { cues, isCue, modeCue } from "@/lib/voice/cues";
import { isSignedByElevenLabs, readPostCallWebhook } from "@/lib/voice/elevenlabs";
import { greeting } from "@/lib/voice/greeting";
import { readSessionToken, signSessionToken } from "@/lib/voice/session-token";

beforeAll(() => vi.stubEnv("VOICE_TOOL_SECRET", "test-secret"));

describe("the off switch", () => {
  it("stops new calls before a credit is touched, but not the ones that are running", async () => {
    vi.resetModules();
    vi.stubEnv("VOICE_PROVIDER", "off");
    const { callsEnabled, voiceProvider } = await import("@/lib/voice/provider");
    expect(callsEnabled()).toBe(false);
    expect(() => voiceProvider()).toThrow(/VOICE_PROVIDER/);
    expect(voiceProvider("mock").id).toBe("mock");
  });
});

describe("the greeting", () => {
  const base = { language: "de", name: "Mia", mode: "socratic", topic: null, firstCall: false, resumed: false } as const;

  it("introduces itself as an AI on the first call only", () => {
    expect(greeting({ ...base, firstCall: true })).toContain("dein KI-Nachhilfelehrer");
    expect(greeting({ ...base, firstCall: true, language: "en" })).toContain("your AI tutor");
    expect(greeting(base)).toBe("Hallo Mia, schön, dass du wieder da bist! Woran arbeitest du gerade?");
  });

  it.each(LEARNING_MODES)("works in %s mode, with and without topic, name and language", (mode) => {
    for (const language of ["de", "en"] as const) {
      for (const topic of [null, "Satz des Pythagoras"]) {
        const text = greeting({ ...base, mode, language, topic, name: null });
        expect(text).not.toMatch(/undefined|null| {2}| ,/);
        expect(text.includes("Pythagoras")).toBe(topic !== null);
      }
    }
  });

  it("picks up after a dropped connection", () => {
    expect(greeting({ ...base, resumed: true })).toBe("Da bin ich wieder, Mia. Machen wir weiter, wo wir waren?");
    expect(greeting({ ...base, resumed: true, name: null, language: "en" })).toBe("I'm back. Shall we pick up where we left off?");
  });

  it("can't be used to smuggle placeholders into the agent's first message", () => {
    expect(greeting({ ...base, topic: "{{secret__session_token}}" })).not.toContain("{{");
  });
});

describe("notes from the app to the tutor", () => {
  it("are recognisable, so they stay out of transcripts", () => {
    for (const text of [...Object.values(cues), ...LEARNING_MODES.map(modeCue)]) expect(isCue(text)).toBe(true);
    expect(isCue("Das System hat fünf Gleichungen.")).toBe(false);
  });
});

describe("the agent definition", () => {
  it("passes a value for every placeholder in the prompt", () => {
    const used = [...VOICE_PROMPT.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).filter((name) => !name.startsWith("system__"));
    expect(new Set([...used, "greeting", "secret__session_token"])).toEqual(new Set(AGENT_VARIABLES));
  });

  it("never shows the session token to the language model", () => {
    expect(VOICE_PROMPT).not.toContain("secret__");
  });

  it("keeps the shared secret in the secret store", () => {
    const request = toolRequest(AGENT_TOOLS[0], "https://lern.example", "sec_1");
    expect(request.tool_config.api_schema.url).toBe("https://lern.example/api/voice/tools/search_materials");
    expect(request.tool_config.api_schema.request_headers["x-lernbuddy-secret"]).toEqual({ secret_id: "sec_1" });
  });

  it("is private, unrecorded and has its safety net above our own limit", () => {
    const agent = agentRequest({ toolIds: [], voiceId: "v", llm: "l", ttsModel: "t", webhookId: null, monitoring: false });
    expect(agent.platform_settings.auth.enable_auth).toBe(true);
    expect(agent.platform_settings.privacy.record_voice).toBe(false);
    expect(agent.conversation_config.conversation.max_duration_seconds).toBe(AGENT_MAX_SECONDS);
    expect(AGENT_MAX_SECONDS).toBeGreaterThan(3600);
  });
});

describe("session tokens for tool calls", () => {
  it("name the session they were made for", () => {
    expect(readSessionToken(signSessionToken("session-1", 60))).toBe("session-1");
  });

  it("are refused when changed, expired or made up", () => {
    const token = signSessionToken("session-1", 60);
    expect(readSessionToken(token.replace("session-1", "session-2"))).toBeNull();
    expect(readSessionToken(signSessionToken("session-1", -1))).toBeNull();
    expect(readSessionToken("session-1.9999999999.")).toBeNull();
    expect(readSessionToken(null)).toBeNull();
  });
});

describe("the post-call webhook", () => {
  const secret = "wsec_x";
  const now = 1_800_000_000;
  const body = JSON.stringify({
    type: "post_call_transcription",
    data: {
      conversation_id: "conv_1",
      status: "done",
      transcript: [
        { role: "agent", message: "Hallo!" },
        { role: "user", message: "[System] 5 minutes are left." },
        { role: "agent", message: null },
        { role: "user", message: "Hi" },
      ],
      metadata: { call_duration_secs: 61.4, cost_fiat: 0.12 },
    },
  });
  const sign = (text: string, time = now) => `t=${time},v0=${createHmac("sha256", secret).update(`${time}.${text}`).digest("hex")}`;

  it("accepts a fresh signature and nothing else", () => {
    expect(isSignedByElevenLabs(body, sign(body), secret, now + 5)).toBe(true);
    expect(isSignedByElevenLabs(`${body} `, sign(body), secret, now)).toBe(false);
    expect(isSignedByElevenLabs(body, sign(body), "other", now)).toBe(false);
    expect(isSignedByElevenLabs(body, sign(body), secret, now + 3600)).toBe(false);
    for (const header of [null, "", "t=1", "v0=abc", `t=${now},v0=`]) expect(isSignedByElevenLabs(body, header, secret, now)).toBe(false);
  });

  it("reads length, cost and what was really said", () => {
    expect(readPostCallWebhook(body)).toEqual({
      conversationId: "conv_1",
      call: {
        live: false,
        seconds: 61,
        costUsd: 0.12,
        turns: [
          { role: "tutor", text: "Hallo!" },
          { role: "student", text: "Hi" },
        ],
      },
    });
    expect(readPostCallWebhook(JSON.stringify({ type: "post_call_audio", data: {} }))).toBeNull();
  });
});
