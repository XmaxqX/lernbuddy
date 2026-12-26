import type { VoiceUsage } from "../../types";

/** The parts of the Gemini Live protocol we use. https://ai.google.dev/api/live */

export const INPUT_RATE = 16_000;
export const OUTPUT_RATE = 24_000;

const ENDPOINT =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";

/** Tokens look like "auth_tokens/abc…" and only work at this address. */
export const socketUrl = (token: string) => `${ENDPOINT}?access_token=${token}`;

interface TokenCount {
  modality?: string;
  tokenCount?: number;
}

export interface UsageMetadata {
  promptTokenCount?: number;
  cachedContentTokenCount?: number;
  responseTokenCount?: number;
  thoughtsTokenCount?: number;
  toolUsePromptTokenCount?: number;
  promptTokensDetails?: TokenCount[];
  cacheTokensDetails?: TokenCount[];
  responseTokensDetails?: TokenCount[];
}

export interface FunctionCall {
  id: string;
  name: string;
  args?: Record<string, unknown>;
}

export interface ServerMessage {
  setupComplete?: object;
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { data?: string } }[] };
    /** What the student said. Comes on its own schedule, sometimes only after the answer. */
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    interrupted?: boolean;
    turnComplete?: boolean;
  };
  toolCall?: { functionCalls?: FunctionCall[] };
  toolCallCancellation?: { ids?: string[] };
  sessionResumptionUpdate?: { newHandle?: string; resumable?: boolean };
  /** The server is about to close the connection: {"timeLeft": "57s"} */
  goAway?: { timeLeft?: string };
  usageMetadata?: UsageMetadata;
}

const decoder = new TextDecoder();

/** Google sends JSON, but often in binary frames. */
export function parseMessage(data: unknown): ServerMessage {
  try {
    return JSON.parse(typeof data === "string" ? data : decoder.decode(data as ArrayBuffer)) as ServerMessage;
  } catch {
    return {};
  }
}

export const clientMessages = {
  /** The rest of the setup is locked into the token. */
  setup: (model: string, handle: string | null) => ({ setup: { model, sessionResumption: handle ? { handle } : {} } }),
  audio: (pcm: Int16Array) => ({ realtimeInput: { audio: { data: toBase64(pcm), mimeType: `audio/pcm;rate=${INPUT_RATE}` } } }),
  /** Nothing more for now. Audio may follow at any time. */
  audioPause: () => ({ realtimeInput: { audioStreamEnd: true } }),
  /** `answer`: the tutor speaks right away, and stops what it was saying. Otherwise it just knows. */
  text: (texts: string[], answer: boolean) => ({
    clientContent: { turns: texts.map((text) => ({ role: "user", parts: [{ text }] })), turnComplete: answer },
  }),
  toolResponse: ({ id, name }: FunctionCall, response: object) => ({ toolResponse: { functionResponses: [{ id, name, response }] } }),
};

export function toBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

export function fromBase64(data: string): Int16Array {
  const text = atob(data);
  const bytes = new Uint8Array(text.length & ~1);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = text.charCodeAt(i);
  return new Int16Array(bytes.buffer);
}

/** "57s" or "3.5s" in seconds. */
export function durationSeconds(duration: string | undefined): number {
  const seconds = Number.parseFloat(duration ?? "");
  return Number.isFinite(seconds) ? seconds : 0;
}

/** Adds up what a conversation uses. Google reports it per turn, with the whole window counted again each time. */
export class UsageMeter {
  readonly usage: VoiceUsage = {
    audioInSeconds: 0,
    audioOutSeconds: 0,
    tokens: { textIn: 0, textInCached: 0, audioIn: 0, audioInCached: 0, textOut: 0, audioOut: 0 },
  };

  add(report: UsageMetadata): void {
    const { tokens } = this.usage;
    const prompt = report.promptTokenCount ?? 0;
    // Without details, count everything as audio. Rather too expensive than too cheap.
    const audioIn = report.promptTokensDetails ? audioOf(report.promptTokensDetails) : prompt;
    const cached = Math.min(report.cachedContentTokenCount ?? 0, prompt);
    const audioCached = report.cacheTokensDetails ? audioOf(report.cacheTokensDetails) : prompt ? Math.round((cached * audioIn) / prompt) : 0;
    tokens.audioIn += audioIn;
    tokens.textIn += Math.max(0, prompt - audioIn) + (report.toolUsePromptTokenCount ?? 0);
    tokens.audioInCached += Math.min(audioCached, audioIn);
    tokens.textInCached += Math.min(Math.max(0, cached - audioCached), Math.max(0, prompt - audioIn));

    const answer = report.responseTokenCount ?? 0;
    const audioOut = report.responseTokensDetails ? audioOf(report.responseTokensDetails) : answer;
    tokens.audioOut += audioOut;
    tokens.textOut += Math.max(0, answer - audioOut) + (report.thoughtsTokenCount ?? 0);
  }
}

const audioOf = (details: TokenCount[]) =>
  details.reduce((sum, { modality, tokenCount }) => sum + (modality === "AUDIO" ? (tokenCount ?? 0) : 0), 0);
