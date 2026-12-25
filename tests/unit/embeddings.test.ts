import { afterEach, describe, expect, it, vi } from "vitest";

import { EMBEDDING_DIMENSIONS } from "@/lib/ai/models";

// The providers' documented answers, so that a change in the SDK or in our
// request shows up here and not in a student's search.
const vector = (size = EMBEDDING_DIMENSIONS) => Array.from({ length: size }, (_, index) => index / size);

interface Sent {
  url: string;
  body: Record<string, unknown> & { requests?: { content: { parts: { text: string }[] }; outputDimensionality: number }[]; input?: string[] };
}

async function setUp(provider: "gemini" | "mistral", answer: (body: Sent["body"]) => object) {
  vi.resetModules();
  vi.stubEnv("EMBEDDING_PROVIDER", provider);
  vi.stubEnv(provider === "gemini" ? "GEMINI_API_KEY" : "MISTRAL_API_KEY", "test-key");
  const sent: Sent[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Sent["body"];
    sent.push({ url: String(url), body });
    return Response.json(answer(body));
  });
  const { embedTexts } = await import("@/lib/ai/embeddings");
  return { embedTexts, sent };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const PASSAGES = [{ text: "x² + px + q = 0", title: "Skriptum, Gleichungen" }, { text: "Satz von Vieta" }];

describe("Gemini", () => {
  it("embeds passages with their title in one request", async () => {
    const { embedTexts, sent } = await setUp("gemini", (body) => ({
      embeddings: (body.requests ?? []).map(() => ({ values: vector() })),
      usageMetadata: { promptTokenCount: 21 },
    }));
    const result = await embedTexts(PASSAGES, "document");
    expect(result.vectors).toHaveLength(2);
    expect(result.tokens).toBe(21);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toContain("models/gemini-embedding-2:batchEmbedContents");
    expect(sent[0].body.requests?.map((request) => request.content.parts[0].text)).toEqual([
      "title: Skriptum, Gleichungen | text: x² + px + q = 0",
      "title: none | text: Satz von Vieta",
    ]);
    expect(sent[0].body.requests?.every((request) => request.outputDimensionality === EMBEDDING_DIMENSIONS)).toBe(true);
  });

  it("marks a question as a question", async () => {
    const { embedTexts, sent } = await setUp("gemini", () => ({ embedding: { values: vector() }, usageMetadata: { promptTokenCount: 6 } }));
    const result = await embedTexts([{ text: "Was ist Vieta?" }], "query");
    expect(result.tokens).toBe(6);
    expect(JSON.stringify(sent[0].body)).toContain("task: search result | query: Was ist Vieta?");
  });
});

describe("Mistral", () => {
  const answer = (body: Sent["body"]) => ({
    id: "1",
    object: "list",
    model: "mistral-embed",
    data: (body.input ?? []).map((_, index) => ({ object: "embedding", index, embedding: vector() })),
    usage: { prompt_tokens: 9, total_tokens: 9 },
  });

  it("embeds passages below their title", async () => {
    const { embedTexts, sent } = await setUp("mistral", answer);
    const result = await embedTexts(PASSAGES, "document");
    expect(result).toMatchObject({ provider: "mistral", model: "mistral-embed", tokens: 9 });
    expect(result.vectors).toHaveLength(2);
    expect(sent[0].body.input).toEqual(["Skriptum, Gleichungen\nx² + px + q = 0", "Satz von Vieta"]);
  });

  it("splits long documents into several requests", async () => {
    const { embedTexts, sent } = await setUp("mistral", answer);
    const result = await embedTexts(Array.from({ length: 30 }, () => ({ text: "a".repeat(2500) })), "document");
    expect(result.vectors).toHaveLength(30);
    expect(sent.length).toBeGreaterThan(2);
  });
});

it("refuses vectors that don't fit the database", async () => {
  const { embedTexts } = await setUp("gemini", () => ({ embedding: { values: vector(768) } }));
  await expect(embedTexts([{ text: "x" }], "query")).rejects.toThrow("768 dimensions");
});
