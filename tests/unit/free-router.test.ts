import { APICallError, type JSONSchema7, type LanguageModelV4, type LanguageModelV4CallOptions, type LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AiBusyError, createFreeRouter, estimateRequest, listRoutes, type Route } from "@/lib/ai/free-router";
import { fitMessages } from "@/lib/chat/fit";
import type { ServerEnv } from "@/lib/env";

const usage = { inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 5, text: 5, reasoning: 0 } };
const finish: LanguageModelV4StreamPart = { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage };
const fail = (statusCode: number, responseHeaders?: Record<string, string>) =>
  new APICallError({ message: `status ${statusCode}`, url: "https://ai.test", requestBodyValues: {}, statusCode, responseHeaders });

type Answer = string | Error | "never" | "nothing";

/** A provider that gives the listed answers one after the other. */
function provider(id: string, answers: Answer[], extra: Partial<Route> = {}): Route & { asked: LanguageModelV4CallOptions[] } {
  const asked: LanguageModelV4CallOptions[] = [];
  const next = async (options: LanguageModelV4CallOptions) => {
    asked.push(options);
    const answer = answers.length > 1 ? answers.shift()! : answers[0];
    if (answer instanceof Error) throw answer;
    if (answer === "never") {
      await new Promise((_, reject) => options.abortSignal?.addEventListener("abort", () => reject(options.abortSignal?.reason)));
    }
    return answer as string;
  };
  const model = {
    specificationVersion: "v4",
    provider: id,
    modelId: "real-name",
    supportedUrls: {},
    doGenerate: async (options) => ({
      content: [{ type: "text", text: await next(options) }],
      finishReason: { unified: "stop", raw: "stop" },
      usage,
      warnings: [],
    }),
    doStream: async (options) => {
      const text = await next(options);
      const parts: LanguageModelV4StreamPart[] = [{ type: "stream-start", warnings: [] }];
      // Google doesn't say in the stream which model is talking.
      if (!id.startsWith("gemini")) parts.push({ type: "response-metadata", modelId: "real-name" });
      if (text !== "nothing") parts.push({ type: "text-start", id: "1" }, { type: "text-delta", id: "1", delta: text }, { type: "text-end", id: "1" });
      parts.push(finish);
      return { stream: new ReadableStream({ start: (c) => (parts.forEach((part) => c.enqueue(part)), c.close()) }) };
    },
  } as LanguageModelV4;
  return { id, model, paid: false, sees: false, maxTokens: 7500, asked, ...extra };
}

const question = (text = "Was ist ein Primfaktor?"): LanguageModelV4CallOptions => ({ prompt: [{ role: "user", content: [{ type: "text", text }] }] });
const photo = (): LanguageModelV4CallOptions => ({
  prompt: [
    { role: "user", content: [{ type: "file", mediaType: "image/jpeg", data: { type: "data", data: new Uint8Array([1]) } }, { type: "text", text: "Stimmt das?" }] },
  ],
});

async function read(router: LanguageModelV4, options = question()) {
  const { stream } = await router.doStream(options);
  let text = "";
  let modelId = "";
  for await (const part of stream as unknown as AsyncIterable<LanguageModelV4StreamPart>) {
    if (part.type === "text-delta") text += part.delta;
    if (part.type === "response-metadata") modelId = part.modelId ?? "";
  }
  return { text, modelId };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("free router", () => {
  const never = async () => false;

  it("says which model answered", async () => {
    const router = createFreeRouter({ routes: [provider("groq:a", ["Hallo"])], mayPay: never });
    expect(await read(router)).toEqual({ text: "Hallo", modelId: "groq:a" });
  });

  it("moves on after a limit and leaves the provider alone for as long as it asked", async () => {
    const first = provider("groq:a", [fail(429, { "retry-after": "120" }), "wieder da"]);
    const second = provider("groq:b", ["Ersatz"]);
    const router = createFreeRouter({ routes: [first, second], mayPay: never });
    expect((await read(router)).modelId).toBe("groq:b");
    vi.advanceTimersByTime(119_000);
    expect((await read(router)).modelId).toBe("groq:b");
    expect(first.asked).toHaveLength(1);
    vi.advanceTimersByTime(2_000);
    expect(await read(router)).toEqual({ text: "wieder da", modelId: "groq:a" });
  });

  it.each([
    ["a server error", fail(503)],
    ["an empty answer", "nothing" as const],
    ["a network error", new TypeError("fetch failed")],
  ])("moves on after %s", async (_, answer) => {
    const router = createFreeRouter({ routes: [provider("groq:a", [answer]), provider("groq:b", ["Ersatz"])], mayPay: never });
    expect((await read(router)).text).toBe("Ersatz");
  });

  it("waits eight seconds for the first word", async () => {
    const slow = provider("groq:a", ["never"]);
    const neighbour = provider("groq:b", ["auch langsam"]);
    const router = createFreeRouter({ routes: [slow, neighbour, provider("cerebras:c", ["Ersatz"])], mayPay: never });
    const answer = read(router);
    await vi.advanceTimersByTimeAsync(7_900);
    expect(slow.asked[0].abortSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect((await answer).text).toBe("Ersatz");
    // When a provider hangs, waiting for each of its models would add up.
    expect(neighbour.asked).toHaveLength(0);
  });

  it("only pays when everything free has failed and the limit allows it", async () => {
    let allowed = false;
    const free = provider("groq:a", [fail(503)]);
    const paid = provider("gemini:b", ["bezahlt"], { paid: true });
    const router = createFreeRouter({ routes: [free, paid], mayPay: async () => allowed });
    await expect(read(router)).rejects.toBeInstanceOf(AiBusyError);
    expect(paid.asked).toHaveLength(0);
    allowed = true;
    expect((await read(router)).modelId).toBe("gemini:b");
  });

  it("skips plans that are too small for the request", async () => {
    const small = provider("groq:a", ["klein"]);
    const large = provider("cloudflare:b", ["groß"], { maxTokens: 100_000 });
    const router = createFreeRouter({ routes: [small, large], mayPay: never });
    expect((await read(router, question("Wort ".repeat(5000)))).text).toBe("groß");
    expect(small.asked).toHaveLength(0);
  });

  it("only shows photos to models that can see", async () => {
    const blind = provider("groq:a", ["blind"]);
    const seeing = provider("groq:b", ["Aufgabe 1 stimmt nicht"], { sees: true });
    const router = createFreeRouter({ routes: [blind, seeing], mayPay: never });
    expect((await read(router, photo())).text).toBe("Aufgabe 1 stimmt nicht");
    expect(blind.asked).toHaveLength(0);
  });

  it("passes on the recognised text when no model can look at a photo", async () => {
    const blind = provider("groq:a", ["ok"]);
    const seeing = provider("groq:b", [fail(429)], { sees: true });
    const router = createFreeRouter({ routes: [seeing, blind], mayPay: never, readPhoto: async () => "80 - 25 = 55" });
    await read(router, photo());
    const sent = JSON.stringify(blind.asked[0].prompt);
    expect(sent).toContain("80 - 25 = 55");
    expect(sent).not.toContain('"file"');
  });

  it("stops at once when the student leaves", async () => {
    const control = new AbortController();
    const second = provider("groq:b", ["Ersatz"]);
    const router = createFreeRouter({ routes: [provider("groq:a", ["never"]), second], mayPay: never });
    const answer = read(router, { ...question(), abortSignal: control.signal });
    control.abort(new Error("gone"));
    await expect(answer).rejects.toThrow("gone");
    expect(second.asked).toHaveLength(0);
  });

  it("takes JSON out of whatever is around it and refuses half an answer", async () => {
    const schema = { type: "object", required: ["title"], properties: { title: { type: "string" } } } satisfies JSONSchema7;
    const half = provider("groq:a", ['{"name": "x"}']);
    const wrapped = provider("groq:b", ['Gern!\n```json\n{"title": "Vieta"}\n```']);
    const router = createFreeRouter({ routes: [half, wrapped], mayPay: never });
    const { content, response } = await router.doGenerate({ ...question(), responseFormat: { type: "json", schema } });
    expect(content).toEqual([{ type: "text", text: '{"title": "Vieta"}' }]);
    expect(response?.modelId).toBe("groq:b");
  });

  it("counts photos and the answer when it estimates a request", () => {
    expect(estimateRequest(photo())).toBeGreaterThan(4000);
    expect(estimateRequest(question("x".repeat(3300)))).toBeGreaterThanOrEqual(3000);
  });
});

describe("which providers are asked", () => {
  const env = (values: Partial<ServerEnv>) => ({ GROQ_PLAN: "free", PAID_FALLBACK_PROVIDER: "gemini", ...values }) as ServerEnv;
  const ids = (values: Partial<ServerEnv>) => listRoutes(env(values)).map((route) => route.id);
  const all = { GROQ_API_KEY: "g", CEREBRAS_API_KEY: "c", CLOUDFLARE_ACCOUNT_ID: "a", CLOUDFLARE_API_TOKEN: "t", GEMINI_API_KEY: "x", MISTRAL_API_KEY: "m" };

  it("starts with Groq and pays last, if at all", () => {
    expect(ids(all)).toEqual([
      "groq:qwen/qwen3.8-27b",
      "groq:openai/gpt-oss-120b",
      "groq:openai/gpt-oss-20b",
      "cerebras:gpt-oss-120b",
      "cloudflare:@cf/openai/gpt-oss-120b",
      "cloudflare:@cf/qwen/qwen3.8-27b",
    ]);
    expect(ids({ ...all, PAID_FALLBACK_ENABLED: true }).at(-1)).toBe("gemini:gemini-3.5-flash-lite");
    expect(ids({ ...all, PAID_FALLBACK_ENABLED: true, PAID_FALLBACK_PROVIDER: "mistral" }).at(-1)).toBe("mistral:mistral-small-latest");
  });

  it("only asks Mistral when the app has to be safe for minors", () => {
    expect(ids({ ...all, PAID_FALLBACK_ENABLED: true, EU_MINOR_SAFE: true })).toEqual(["mistral:mistral-small-latest"]);
  });

  it("sends Groq what its models accept", async () => {
    const sent: Record<string, unknown>[] = [];
    vi.useRealTimers();
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body));
      const event = { id: "1", model: "x", choices: [{ index: 0, delta: { role: "assistant", content: "Hi" }, finish_reason: "stop" }] };
      return new Response(`data: ${JSON.stringify(event)}\n\ndata: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } });
    });
    const [qwen, oss] = listRoutes(env({ GROQ_API_KEY: "g" }));
    for (const { model } of [qwen, oss]) await (await model.doStream({ ...question(), maxOutputTokens: 900, reasoning: "low" })).stream.cancel();
    expect(sent[0]).toMatchObject({ model: "qwen/qwen3.8-27b", reasoning_effort: "low", reasoning_format: "hidden", max_completion_tokens: 900 });
    expect(sent[1]).toMatchObject({ model: "openai/gpt-oss-120b", reasoning_effort: "low", include_reasoning: false, max_completion_tokens: 900 });
    expect(sent[0]).not.toHaveProperty("include_reasoning");
    expect(sent[1]).not.toHaveProperty("reasoning_format");
    expect(sent[0]).not.toHaveProperty("max_tokens");
    vi.unstubAllGlobals();
  });
});

describe("shortening a conversation", () => {
  const user = (content: string) => ({ role: "user" as const, content });
  const tutor = (content: string) => ({ role: "assistant" as const, content });

  it("drops the oldest messages and starts with the student", () => {
    const messages = [user("a".repeat(400)), tutor("b".repeat(400)), user("c".repeat(400)), tutor("d".repeat(400)), user("e".repeat(40))];
    expect(fitMessages(messages, 100_000)).toEqual(messages);
    expect(fitMessages(messages, 300).map((message) => String(message.content)[0])).toEqual(["c", "d", "e"]);
    expect(fitMessages(messages, 200).map((message) => String(message.content)[0])).toEqual(["e"]);
  });

  it("always keeps the question", () => {
    expect(fitMessages([user("x".repeat(9000))], 10)).toHaveLength(1);
  });
});
