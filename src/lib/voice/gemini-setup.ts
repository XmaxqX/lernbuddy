import type { VoiceUsage } from "./types";

/**
 * What we ask of Gemini Live, and what it costs. Without secrets and without
 * server code, so tests and `npm run voice:check` can use it, too.
 * Protocol: https://ai.google.dev/api/live
 */

/** Paid tier only. gemini-live-duplex-1 is experimental and must not be used. */
export const GEMINI_LIVE_MODEL = "gemini-live-1";

interface FunctionTool {
  name: string;
  description: string;
  parameters: { properties: Record<string, object>; required: readonly string[] };
}

export interface GeminiSetupInput {
  instructions: string;
  tools: readonly FunctionTool[];
  voice: string;
  /** When the conversation is longer than this, the oldest half is dropped. */
  contextTokens: number;
}

export function geminiSetup({ instructions, tools, voice, contextTokens }: GeminiSetupInput) {
  return {
    model: `models/${GEMINI_LIVE_MODEL}`,
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
      // No thinkingConfig: the default is the fastest one, and the only one that allows blocking functions.
    },
    systemInstruction: { parts: [{ text: instructions }] },
    tools: [
      {
        functionDeclarations: tools.map(({ name, description, parameters }) => ({
          name,
          description,
          // The tutor waits for the answer. Otherwise it would talk about material it hasn't seen yet.
          behavior: "BLOCKING",
          ...(Object.keys(parameters.properties).length > 0
            ? { parameters: googleSchema({ type: "object", properties: parameters.properties, required: parameters.required }) }
            : {}),
        })),
      },
    ],
    realtimeInputConfig: {
      automaticActivityDetection: {
        // Students need time to think in the middle of a sentence.
        endOfSpeechSensitivity: "END_SENSITIVITY_LOW",
        silenceDurationMs: 800,
      },
      activityHandling: "START_OF_ACTIVITY_INTERRUPTS",
    },
    // Without compression Google ends a call after 15 minutes. The window is
    // small because every turn is billed with everything that is still in it.
    contextWindowCompression: { triggerTokens: contextTokens, slidingWindow: { targetTokens: Math.round(contextTokens / 2) } },
    inputAudioTranscription: {},
    outputAudioTranscription: {},
  };
}

export type GeminiSetup = ReturnType<typeof geminiSetup>;

/**
 * The fields a token fixes, so a browser can't change them. The same rule as in
 * Google's own SDK: two levels deep, arrays as a whole. sessionResumption stays
 * out, because the browser has to add the handle when it reconnects.
 */
export function lockedFields(setup: object): string {
  return Object.entries(setup)
    .flatMap(([key, value]) =>
      typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).length > 0
        ? Object.keys(value).map((inner) => `${key}.${inner}`)
        : [key],
    )
    .join(",");
}

/** JSON Schema the way Google writes it: types in capitals. */
function googleSchema(schema: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(schema).map(([key, value]) => {
      if (key === "type" && typeof value === "string") return [key, value.toUpperCase()];
      if (key === "properties") {
        return [key, Object.fromEntries(Object.entries(value as Record<string, Record<string, unknown>>).map(([name, inner]) => [name, googleSchema(inner)]))];
      }
      if (key === "items") return [key, googleSchema(value as Record<string, unknown>)];
      return [key, value];
    }),
  );
}

/** USD per million tokens, paid tier, 26 December 2026. https://ai.google.dev/gemini-api/docs/pricing */
const PRICES = { textIn: 0.75, textInCached: 0.0375, audioIn: 3, audioInCached: 0.15, textOut: 4.5, audioOut: 12 } as const;

/**
 * Google bills every turn with the whole conversation that is still in the
 * window, so the tokens add up to far more than what was said. Most of them
 * should be cached, at a twentieth of the price.
 */
export function geminiCost({ tokens }: Pick<VoiceUsage, "tokens">): number {
  const usd =
    (tokens.textIn - tokens.textInCached) * PRICES.textIn +
    tokens.textInCached * PRICES.textInCached +
    (tokens.audioIn - tokens.audioInCached) * PRICES.audioIn +
    tokens.audioInCached * PRICES.audioInCached +
    tokens.textOut * PRICES.textOut +
    tokens.audioOut * PRICES.audioOut;
  return Math.max(0, usd) / 1_000_000;
}
