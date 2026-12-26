import "server-only";

import { createGoogle } from "@ai-sdk/google";
import { createMistral } from "@ai-sdk/mistral";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { APICallError, type LanguageModelV4, type LanguageModelV4CallOptions, type LanguageModelV4StreamPart } from "@ai-sdk/provider";

import type { ServerEnv } from "../env";
import { log } from "../log";

/**
 * Free chat for students: asks one free provider after the other until one
 * answers. All of them are used under terms that rule out training on what
 * students write. Tiers that allow it (Gemini's free tier, OpenRouter's :free
 * models, Mistral's free mode, Kilo Gateway) must never be added here.
 *
 * Limits checked on 26 December 2026. They count for the whole app, not per
 * student: about 200 messages a day fit into all free plans together.
 * - Groq free plan: 10 requests a minute and 100 a day, 8,000 tokens a minute
 *   and 200,000 a day, per model. https://console.groq.com/docs/rate-limits
 * - Cerebras: no permanent free plan, only a $5 trial for 30 days, then prepaid.
 * - Cloudflare Workers AI: 10,000 neurons a day, about 65 messages.
 */
export interface Route {
  /** "provider:model", the way it shows up in the cost overview. */
  id: string;
  model: LanguageModelV4;
  paid: boolean;
  /** Can look at photos. */
  sees: boolean;
  /** The largest request the plan lets through, question and answer together. */
  maxTokens: number;
}

/** Every provider and every paid fallback is busy, down or used up for today. */
export class AiBusyError extends Error {
  constructor(options?: { cause?: unknown }) {
    super("No AI provider is available right now", options);
    this.name = "AiBusyError";
  }
}

export function listRoutes(env: ServerEnv): Route[] {
  const mistral = (): Route[] =>
    env.MISTRAL_API_KEY
      ? [{ id: "mistral:mistral-small-latest", model: createMistral({ apiKey: env.MISTRAL_API_KEY })("mistral-small-latest"), paid: true, sees: true, maxTokens: 100_000 }]
      : [];
  // Only a provider in the EU whose terms allow apps for under-18s.
  if (env.EU_MINOR_SAFE) return mistral();

  const routes: Route[] = [];
  if (env.GROQ_API_KEY) {
    const groq = createOpenAICompatible({
      name: "groq",
      baseURL: "https://api.groq.com/openai/v1",
      apiKey: env.GROQ_API_KEY,
      includeUsage: true,
      supportsStructuredOutputs: true,
      transformRequestBody: groqBody,
    });
    const maxTokens = env.GROQ_PLAN === "free" ? 7500 : 100_000;
    routes.push(
      { id: "groq:qwen/qwen3.8-27b", model: groq("qwen/qwen3.8-27b"), paid: false, sees: true, maxTokens },
      { id: "groq:openai/gpt-oss-120b", model: groq("openai/gpt-oss-120b"), paid: false, sees: false, maxTokens },
      { id: "groq:openai/gpt-oss-20b", model: groq("openai/gpt-oss-20b"), paid: false, sees: false, maxTokens },
    );
  }
  if (env.CEREBRAS_API_KEY) {
    const cerebras = createOpenAICompatible({
      name: "cerebras",
      baseURL: "https://api.cerebras.ai/v1",
      apiKey: env.CEREBRAS_API_KEY,
      includeUsage: true,
      supportsStructuredOutputs: true,
      transformRequestBody: (body) => ({ ...withRules(body), reasoning_effort: "low" }),
    });
    routes.push({ id: "cerebras:gpt-oss-120b", model: cerebras("gpt-oss-120b"), paid: false, sees: false, maxTokens: 28_000 });
  }
  if (env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN) {
    const cloudflare = createOpenAICompatible({
      name: "cloudflare",
      baseURL: `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/v1`,
      apiKey: env.CLOUDFLARE_API_TOKEN,
      includeUsage: true,
      supportsStructuredOutputs: true,
      transformRequestBody: (body) => ({ ...withRules(body), reasoning_effort: "low" }),
    });
    routes.push(
      { id: "cloudflare:@cf/openai/gpt-oss-120b", model: cloudflare("@cf/openai/gpt-oss-120b"), paid: false, sees: false, maxTokens: 100_000 },
      // Several times the price of the model above, so it only gets the photos.
      { id: "cloudflare:@cf/qwen/qwen3.8-27b", model: cloudflare("@cf/qwen/qwen3.8-27b"), paid: false, sees: true, maxTokens: 100_000 },
    );
  }
  if (env.PAID_FALLBACK_ENABLED) {
    if (env.PAID_FALLBACK_PROVIDER === "mistral") routes.push(...mistral());
    else if (env.GEMINI_API_KEY) {
      const gemini = createGoogle({ apiKey: env.GEMINI_API_KEY });
      routes.push({ id: "gemini:gemini-3.5-flash-lite", model: gemini("gemini-3.5-flash-lite"), paid: true, sees: true, maxTokens: 500_000 });
    }
  }
  return routes;
}

type Body = Record<string, unknown>;

/**
 * Thinking helps a tutor check calculations and ask better questions, but
 * nobody waits ten seconds for it. About 300 tokens were the sweet spot in
 * tests. None of these providers takes a number, so it is the lowest effort
 * plus a deadline for the first word.
 */
function groqBody({ max_tokens, reasoning_effort, ...body }: Body): Body {
  const limit = { max_completion_tokens: max_tokens };
  if (String(body.model).startsWith("openai/")) return { ...withRules(body), ...limit, reasoning_effort: "low", include_reasoning: false };
  // Groq only holds the gpt-oss models strictly to a schema.
  const format = body.response_format as { json_schema?: object } | undefined;
  return {
    ...withRules(body),
    ...limit,
    ...(format?.json_schema ? { response_format: { ...format, json_schema: { ...format.json_schema, strict: false } } } : {}),
    reasoning_effort: reasoning_effort === "none" ? "none" : "low",
    reasoning_format: "hidden",
  };
}

/** Open models are held to the shape of the JSON but don't get to see the descriptions in it. */
function withRules(body: Body): Body {
  const schema = (body.response_format as { json_schema?: { schema?: unknown } } | undefined)?.json_schema?.schema;
  if (!schema) return body;
  const rules = `Your answer is JSON that follows this schema. Every "description" in it is a rule for that field:\n${JSON.stringify(schema)}`;
  return { ...body, messages: [{ role: "system", content: rules }, ...(body.messages as unknown[])] };
}

const FIRST_WORD_MS = 8_000;
const FIRST_WORD_PAID_MS = 20_000;
const WHOLE_ANSWER_MS = 60_000;
/** On small plans the answer counts against the same limit as the question. */
const REPLY_TOKENS = 2_000;

interface RouterOptions {
  routes: Route[];
  /** Asked only after every free route has failed. */
  mayPay: () => Promise<boolean>;
  /** Reads a photo without a model. Its text stands in for the photo when no model that can see is available. */
  readPhoto?: (jpeg: Uint8Array) => Promise<string>;
}

export function createFreeRouter({ routes, mayPay, readPhoto }: RouterOptions): LanguageModelV4 {
  /** Routes that said no, and until when to leave them alone. */
  const resting = new Map<string, number>();

  async function firstThatWorks<T>(
    options: LanguageModelV4CallOptions,
    patience: (route: Route) => number,
    ask: (route: Route, options: LanguageModelV4CallOptions) => Promise<T>,
  ): Promise<T> {
    const needed = estimateRequest(options);
    const fitting = routes.filter((route) => (route.sees || !hasPhoto(options)) && needed <= route.maxTokens);
    // The other way round: a model that can see is too expensive for plain text at Cloudflare.
    const useful = fitting.filter((route) => hasPhoto(options) || route.id !== "cloudflare:@cf/qwen/qwen3.8-27b");
    let problem: unknown;
    for (const route of useful) {
      if ((resting.get(route.id) ?? 0) > Date.now()) continue;
      if (route.paid && !(await mayPay())) continue;
      const control = new AbortController();
      const stop = () => control.abort(options.abortSignal?.reason);
      options.abortSignal?.addEventListener("abort", stop, { once: true });
      const timer = setTimeout(() => control.abort(new DOMException("too slow", "TimeoutError")), patience(route));
      try {
        const result = await ask(route, { ...options, maxOutputTokens: replyLimit(route, options), abortSignal: control.signal });
        resting.delete(route.id);
        return result;
      } catch (error) {
        if (options.abortSignal?.aborted) throw error;
        problem = error;
        const seconds = restSeconds(error);
        // Limits count per model. But if one model hangs, so do its neighbours, and nobody waits 8 seconds for each of them.
        const affected = control.signal.aborted ? routes.filter((other) => company(other) === company(route)) : [route];
        for (const { id } of affected) resting.set(id, Math.max(resting.get(id) ?? 0, Date.now() + seconds * 1000));
        log.warn("ai.route_failed", { route: route.id, status: statusOf(error), slow: control.signal.aborted, restSeconds: seconds, error });
      } finally {
        clearTimeout(timer);
        options.abortSignal?.removeEventListener("abort", stop);
      }
    }
    throw new AiBusyError({ cause: problem });
  }

  return {
    specificationVersion: "v4",
    provider: "free-router",
    modelId: "free-router",
    supportedUrls: {},

    doGenerate: (options) =>
      firstThatWorks(
        options,
        () => WHOLE_ANSWER_MS,
        async (route, settings) => {
          const result = await route.model.doGenerate(settings);
          const content = options.responseFormat?.type === "json" ? result.content.map(onlyJson(options.responseFormat.schema)) : result.content;
          return { ...result, content, response: { ...result.response, modelId: route.id } };
        },
      ),

    async doStream(options) {
      const stream = (settings: LanguageModelV4CallOptions) =>
        firstThatWorks(
          settings,
          (route) => (route.paid ? FIRST_WORD_PAID_MS : FIRST_WORD_MS),
          async (route, attempt) => {
            const result = await route.model.doStream(attempt);
            return { ...result, stream: await begun(result.stream, route.id) };
          },
        );
      try {
        return await stream(options);
      } catch (error) {
        if (!hasPhoto(options) || !(error instanceof AiBusyError)) throw error;
        return stream(await withoutPhotos(options, readPhoto));
      }
    },
  };
}

const company = (route: Route) => route.id.slice(0, route.id.indexOf(":"));

function replyLimit(route: Route, options: LanguageModelV4CallOptions) {
  const wanted = options.maxOutputTokens ?? REPLY_TOKENS;
  return route.maxTokens < 10_000 ? Math.min(wanted, REPLY_TOKENS) : wanted;
}

const PHOTO_TOKENS = 2048;

/** Rounded up: German text has about 3.3 characters per token. */
export function estimateRequest(options: Pick<LanguageModelV4CallOptions, "prompt" | "tools" | "responseFormat" | "maxOutputTokens">): number {
  let characters = JSON.stringify(options.tools ?? []).length;
  if (options.responseFormat?.type === "json") characters += JSON.stringify(options.responseFormat.schema ?? {}).length;
  let photos = 0;
  for (const message of options.prompt) {
    if (typeof message.content === "string") {
      characters += message.content.length;
      continue;
    }
    for (const part of message.content) {
      if (part.type === "file") photos += 1;
      else if (part.type === "text" || part.type === "reasoning") characters += part.text.length;
      else characters += JSON.stringify(part).length;
    }
  }
  return Math.ceil(characters / 3.3) + photos * PHOTO_TOKENS + Math.min(options.maxOutputTokens ?? REPLY_TOKENS, REPLY_TOKENS);
}

const hasPhoto = ({ prompt }: LanguageModelV4CallOptions) =>
  prompt.some((message) => message.role === "user" && message.content.some((part) => part.type === "file"));

async function withoutPhotos(options: LanguageModelV4CallOptions, readPhoto: RouterOptions["readPhoto"]): Promise<LanguageModelV4CallOptions> {
  const prompt = await Promise.all(
    options.prompt.map(async (message) => {
      if (message.role !== "user") return message;
      const content = await Promise.all(
        message.content.map(async (part) => {
          if (part.type !== "file") return part;
          const data = part.data.type === "data" && typeof part.data.data !== "string" ? part.data.data : null;
          const text = data && readPhoto ? await readPhoto(data).catch(() => "") : "";
          return {
            type: "text" as const,
            text: text
              ? `(You can't look at the photo right now. Automatic text recognition found this in it, possibly with errors and without handwriting: """${text.slice(0, 4000)}""")`
              : "(The photo could not be opened. Say so in one sentence and ask the student to type the task.)",
          };
        }),
      );
      return { ...message, content };
    }),
  );
  return { ...options, prompt };
}

/** Waits for the first word or tool call. Until then the next route can still take over. */
async function begun(stream: ReadableStream<LanguageModelV4StreamPart>, routeId: string): Promise<ReadableStream<LanguageModelV4StreamPart>> {
  const reader = stream.getReader();
  const held: LanguageModelV4StreamPart[] = [];
  const named = (part: LanguageModelV4StreamPart) => (part.type === "response-metadata" ? { ...part, modelId: routeId } : part);
  for (;;) {
    const { done, value } = await reader.read();
    if (done || value.type === "finish") throw new Error("empty answer");
    if (value.type === "error") throw value.error;
    held.push(named(value));
    if (value.type.startsWith("tool-") || (value.type === "text-delta" && value.delta.trim())) break;
  }
  // Not every provider says which model is talking, but the bill depends on it.
  held.splice(1, 0, { type: "response-metadata", modelId: routeId });
  return new ReadableStream({
    start(controller) {
      for (const part of held) controller.enqueue(part);
    },
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) controller.close();
      else controller.enqueue(named(value));
    },
    cancel: (reason) => reader.cancel(reason),
  });
}

/** Some models wrap JSON in a code block or a sentence. */
const onlyJson =
  (schema: { required?: readonly string[] } | undefined) =>
  <T extends { type: string }>(part: T): T => {
    if (part.type !== "text") return part;
    const { text } = part as unknown as { text: string };
    const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
    const value = JSON.parse(json) as Record<string, unknown>;
    const missing = schema?.required?.find((key) => !(key in value));
    if (missing) throw new Error(`answer without "${missing}"`);
    return { ...part, text: json };
  };

function statusOf(error: unknown): number | undefined {
  return APICallError.isInstance(error) ? error.statusCode : undefined;
}

/** How long a route is left alone after an error. */
export function restSeconds(error: unknown): number {
  const status = statusOf(error);
  if (status === 429) {
    const header = APICallError.isInstance(error) ? Number(error.responseHeaders?.["retry-after"]) : NaN;
    return Number.isFinite(header) && header > 0 ? Math.min(header, 86_400) : 60;
  }
  // The request itself was the problem: too long, or something this model can't do.
  if (status === 400 || status === 413 || status === 422) return 0;
  // No credit left, wrong key, model gone. Needs a person, so don't ask all the time.
  if (status === 401 || status === 402 || status === 403 || status === 404) return 600;
  return 30;
}
