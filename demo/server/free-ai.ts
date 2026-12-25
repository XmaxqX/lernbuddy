import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModelV4, LanguageModelV4CallOptions, LanguageModelV4StreamPart } from "@ai-sdk/provider";

/**
 * A real AI for the demo, without a key: Kilo Gateway lets anyone use its free
 * models, 200 requests an hour per address. In return the messages may be
 * stored and trained on, so a visitor has to agree first (see demo-menu.tsx).
 * https://kilo.ai/docs/gateway/authentication
 */
const kilo = createOpenAICompatible({
  name: "kilo",
  baseURL: "https://ai-gateway.kilo.ai/api/v1",
  includeUsage: true,
  supportsStructuredOutputs: true,
  transformRequestBody: ({ reasoning_effort: effort, ...body }) => {
    const messages = body.messages as { role: string; content: unknown }[];
    const schema = (body.response_format as { json_schema?: { schema: unknown } } | undefined)?.json_schema?.schema;
    // After a tool call the thinking is already done.
    const thinks = effort !== "none" && messages.at(-1)?.role === "user";
    return {
      ...body,
      messages: schema ? [{ role: "system", content: rulesOf(schema) }, ...messages] : messages,
      // Enough to check a calculation, and the first word still comes after about four seconds.
      reasoning: thinks ? { max_tokens: schema ? 1000 : 300 } : { enabled: false },
    };
  },
});

/** These models are held to the shape of the JSON but don't get to see the descriptions in it. */
const rulesOf = (schema: unknown) =>
  `Your answer is JSON that follows this schema. Every "description" in it is a rule for that field:\n${JSON.stringify(schema)}`;

const BEST = "nvidia/nemotron-3.5-super-vl:free";
const SPARE = "particle-ai/particle-1:free";
/** Free models are overloaded now and then. Then the next one answers. Not all of them read photos or stick to a JSON schema. */
const models = (options: LanguageModelV4CallOptions) =>
  options.responseFormat?.type === "json" || hasPhoto(options) ? [BEST, SPARE] : [BEST, "kilo-auto/free", SPARE];

const hasPhoto = ({ prompt }: LanguageModelV4CallOptions) =>
  prompt.some((message) => message.role === "user" && message.content.some((part) => part.type === "file"));

/** The app gives an answer 45 seconds to begin. */
const PATIENCE = { start: 14_000, whole: 60_000 };

async function firstThatWorks<T>(
  options: LanguageModelV4CallOptions,
  patience: number,
  attempt: (model: LanguageModelV4, options: LanguageModelV4CallOptions) => PromiseLike<T>,
): Promise<T> {
  let problem: unknown;
  for (const id of models(options)) {
    const control = new AbortController();
    const stop = () => control.abort(options.abortSignal?.reason);
    options.abortSignal?.addEventListener("abort", stop, { once: true });
    const timer = setTimeout(() => control.abort(new Error("too slow")), patience);
    try {
      return await attempt(kilo(id), { ...options, abortSignal: control.signal });
    } catch (error) {
      if (options.abortSignal?.aborted) throw error;
      console.info(`${id} did not answer`, error instanceof Error ? error.message : error);
      problem = error;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("No free model answered", { cause: problem });
}

export const freeModel: Pick<LanguageModelV4, "doGenerate" | "doStream"> = {
  doGenerate: (options) =>
    firstThatWorks(options, PATIENCE.whole, async (model, settings) => {
      const result = await model.doGenerate(settings);
      if (options.responseFormat?.type === "json") {
        for (const part of result.content) if (part.type === "text") JSON.parse(part.text);
      }
      return result;
    }),
  async doStream(options) {
    const answer = (settings: LanguageModelV4CallOptions) =>
      firstThatWorks(settings, PATIENCE.start, async (model, attempt) => ({ stream: await begun((await model.doStream(attempt)).stream) }));
    try {
      return await answer(options).catch((error: unknown) => {
        if (!hasPhoto(options) || options.abortSignal?.aborted) throw error;
        return answer(withoutPhotos(options));
      });
    } catch (error) {
      if (!options.abortSignal?.aborted) dispatchEvent(new Event("demo:ai-busy"));
      throw error;
    }
  },
};

/** Models that read photos are often unavailable. Then the tutor says so and asks for the task in words. */
function withoutPhotos(options: LanguageModelV4CallOptions): LanguageModelV4CallOptions {
  const instead = { type: "text" as const, text: "(The photo could not be opened. Say so in one sentence and ask the student to type the task.)" };
  return {
    ...options,
    prompt: options.prompt.map((message) =>
      message.role === "user" ? { ...message, content: message.content.map((part) => (part.type === "file" ? instead : part)) } : message,
    ),
  };
}

/** Waits for the first word or tool call. Until then another model can still take over. */
async function begun(stream: ReadableStream<LanguageModelV4StreamPart>): Promise<ReadableStream<LanguageModelV4StreamPart>> {
  const reader = stream.getReader();
  const held: LanguageModelV4StreamPart[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done || value.type === "finish") throw new Error("empty answer");
    if (value.type === "error") throw value.error;
    held.push(value);
    if (value.type.startsWith("tool-") || (value.type === "text-delta" && value.delta.trim())) break;
  }
  return new ReadableStream({
    start(controller) {
      for (const part of held) controller.enqueue(part);
    },
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel: (reason) => reader.cancel(reason),
  });
}
