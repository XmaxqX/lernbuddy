import "server-only";

import { createGoogle } from "@ai-sdk/google";
import { createMistral } from "@ai-sdk/mistral";
import { embedMany } from "ai";

import { requireEnv, serverEnv } from "../env";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODELS } from "./models";

export interface EmbeddingInput {
  text: string;
  /** Document name and heading: helps the model place a short passage. */
  title?: string;
}

export interface EmbeddingResult {
  vectors: number[][];
  tokens: number;
  provider: string;
  model: string;
}

/** Somebody is waiting for the answer to a question, so it gets one short try. Search by words still works without it. */
const QUERY_LIMITS = () => ({ maxRetries: 0, abortSignal: AbortSignal.timeout(4_000) });

/** Documents and questions are embedded slightly differently; `purpose` says which one it is. */
export async function embedTexts(inputs: EmbeddingInput[], purpose: "document" | "query"): Promise<EmbeddingResult> {
  const provider = serverEnv().EMBEDDING_PROVIDER;
  const model = EMBEDDING_MODELS[provider];
  if (inputs.length === 0) return { vectors: [], tokens: 0, provider, model };
  const limits = purpose === "query" ? QUERY_LIMITS() : {};

  if (provider === "mock") {
    return { vectors: inputs.map((input) => mockVector(`${input.title ?? ""} ${input.text}`)), tokens: 0, provider, model };
  }

  if (provider === "gemini") {
    if (serverEnv().EU_MINOR_SAFE) throw new Error("EU_MINOR_SAFE rules out Gemini. Set EMBEDDING_PROVIDER=mistral.");
    // gemini-embedding-2 takes the task as part of the text, see ai.google.dev/gemini-api/docs/embeddings
    const { embeddings, responses } = await embedMany({
      model: createGoogle({ apiKey: requireEnv("GEMINI_API_KEY") }).embeddingModel(model),
      values: inputs.map((input) =>
        purpose === "query"
          ? `task: search result | query: ${input.text}`
          : `title: ${input.title ?? "none"} | text: ${input.text}`,
      ),
      dimensions: EMBEDDING_DIMENSIONS,
      maxParallelCalls: 4,
      ...limits,
    });
    return { vectors: checked(embeddings), tokens: geminiTokens(responses), provider, model };
  }

  // Mistral limits the tokens per request, so batches are cut by size.
  const embedder = createMistral({ apiKey: requireEnv("MISTRAL_API_KEY") }).embeddingModel(model);
  const vectors: number[][] = [];
  let tokens = 0;
  for (const batch of batchesBySize(inputs.map((input) => (input.title ? `${input.title}\n${input.text}` : input.text)), 30_000)) {
    const { embeddings, usage } = await embedMany({ model: embedder, values: batch, ...limits });
    vectors.push(...embeddings);
    tokens += usage.tokens || 0;
  }
  return { vectors: checked(vectors), tokens, provider, model };
}

/** The SDK leaves out Gemini's token count, but it hands over the whole answer. */
function geminiTokens(responses: ({ body?: unknown } | undefined)[] | undefined): number {
  return (responses ?? []).reduce((sum, response) => {
    const body = response?.body as { usageMetadata?: { promptTokenCount?: number } } | undefined;
    return sum + (body?.usageMetadata?.promptTokenCount ?? 0);
  }, 0);
}

function batchesBySize(texts: string[], maxCharacters: number): string[][] {
  const batches: string[][] = [];
  let size = 0;
  for (const text of texts) {
    if (batches.length === 0 || size + text.length > maxCharacters) {
      batches.push([]);
      size = 0;
    }
    batches[batches.length - 1].push(text);
    size += text.length;
  }
  return batches;
}

function checked(vectors: number[][]): number[][] {
  for (const vector of vectors) {
    if (vector.length !== EMBEDDING_DIMENSIONS) {
      throw new Error(`Embedding has ${vector.length} dimensions, the database column expects ${EMBEDDING_DIMENSIONS}.`);
    }
  }
  return vectors;
}

/** Hashed word pieces: no understanding, but similar words end up close, which is enough to try out the app. */
export function mockVector(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  for (const word of words) {
    const padded = ` ${word} `;
    for (let i = 0; i < padded.length - 2; i += 1) {
      let hash = 2166136261;
      for (const char of padded.slice(i, i + 3)) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16777619);
      vector[Math.abs(hash) % EMBEDDING_DIMENSIONS] += 1;
    }
  }
  const length = Math.hypot(...vector) || 1;
  return vector.map((value) => value / length);
}
