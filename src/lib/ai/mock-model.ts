import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4Content,
  LanguageModelV4GenerateResult,
  LanguageModelV4StreamPart,
} from "@ai-sdk/provider";

/**
 * AI_PROVIDER=mock: the whole app runs without a key and without cost. It walks
 * the same code paths as a real model (streaming, tool calls, citations,
 * structured output), it just isn't clever. Answers say that they are canned.
 */
export function createMockModel(modelId: string): LanguageModelV4 {
  return {
    specificationVersion: "v4",
    provider: "mock",
    modelId,
    supportedUrls: {},
    async doGenerate(options): Promise<LanguageModelV4GenerateResult> {
      const content = answer(options);
      return { content, finishReason: { unified: finish(content), raw: undefined }, usage: usage(options, content), warnings: [] };
    },
    async doStream(options) {
      const content = answer(options);
      const stream = new ReadableStream<LanguageModelV4StreamPart>({
        async start(controller) {
          controller.enqueue({ type: "stream-start", warnings: [] });
          for (const part of content) {
            if (part.type === "text") {
              controller.enqueue({ type: "text-start", id: "text" });
              for (const word of part.text.split(/(?<=\s)/)) {
                if (options.abortSignal?.aborted) break;
                controller.enqueue({ type: "text-delta", id: "text", delta: word });
                await new Promise((resolve) => setTimeout(resolve, 40));
              }
              controller.enqueue({ type: "text-end", id: "text" });
            } else if (part.type === "tool-call") {
              controller.enqueue(part);
            }
          }
          controller.enqueue({
            type: "finish",
            finishReason: { unified: finish(content), raw: undefined },
            usage: usage(options, content),
          });
          controller.close();
        },
      });
      return { stream };
    },
  };
}

function finish(content: LanguageModelV4Content[]) {
  return content.some((part) => part.type === "tool-call") ? "tool-calls" : "stop";
}

function usage(options: LanguageModelV4CallOptions, content: LanguageModelV4Content[]) {
  const input = Math.ceil(JSON.stringify(options.prompt).length / 4);
  const output = Math.ceil(content.map((part) => (part.type === "text" ? part.text : "")).join("").length / 4);
  return {
    inputTokens: { total: input, noCache: input, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: output, text: output, reasoning: undefined },
  };
}

interface Turn {
  role: string;
  text: string;
  hasFile: boolean;
}

function readPrompt(options: LanguageModelV4CallOptions) {
  const turns: Turn[] = [];
  let system = "";
  for (const message of options.prompt) {
    if (message.role === "system") {
      system += `${message.content}\n`;
      continue;
    }
    const texts: string[] = [];
    let hasFile = false;
    for (const part of message.content) {
      if (part.type === "text") texts.push(part.text);
      if (part.type === "file") hasFile = true;
    }
    turns.push({ role: message.role, text: texts.join("\n"), hasFile });
  }
  return { system, turns };
}

function answer(options: LanguageModelV4CallOptions): LanguageModelV4Content[] {
  const { system, turns } = readPrompt(options);
  const last = turns.at(-1);
  const everything = turns.map((turn) => turn.text).join("\n");

  if (options.responseFormat?.type === "json") {
    return [{ type: "text", text: JSON.stringify(structured(options.responseFormat.name, everything)) }];
  }
  if (system.includes("TRANSCRIBE")) {
    const pages = [...everything.matchAll(/page (\d+)/gi)].map((match) => match[1]);
    const text = "Testmodus: Hier stünde der gelesene Text. Quadratische Gleichungen löst man mit der kleinen Lösungsformel.";
    return [{ type: "text", text: (pages.length ? pages : ["1"]).map((page) => `=== PAGE ${page} ===\n${text}`).join("\n\n") }];
  }

  const german = !/Current language: English/.test(system);
  const quiz = /Current mode: (Quiz|Exam Drill)/.test(system);
  const lastStudent = turns.findLast((turn) => turn.role === "user");
  const asked = turns.slice(0, -1).some((turn) => turn.role === "assistant" && turn.text.includes("?"));

  // Grade the last answer once, then continue after the tool result.
  if (quiz && asked && last?.role === "user" && options.tools?.some((tool) => tool.type === "function" && tool.name === "record_answer")) {
    const correct = /\b(5|1|richtig|true|korrekt)\b/i.test(last.text);
    return [
      {
        type: "tool-call",
        toolCallId: `call_${turns.length}`,
        toolName: "record_answer",
        input: JSON.stringify({ topic: "Quadratische Gleichungen", question: "x² − 6x + 5 = 0", correct }),
      },
    ];
  }

  const source = /\[(\d+)\] /.exec(system.split("MATERIAL EXCERPTS")[1] ?? "")?.[1];
  const lines = german
    ? [
        "*Testmodus: Diese Antwort ist vorgefertigt.*",
        lastStudent?.hasFile ? "Danke für das Foto." : null,
        quiz
          ? "Nächste Frage: Welche zwei Lösungen hat $x^2 - 6x + 5 = 0$?"
          : `Schauen wir uns an, was gegeben ist${source ? ` [${source}]` : ""}. Welche Form hat die Gleichung $x^2 + px + q = 0$, wenn du $p$ und $q$ abliest?`,
        quiz ? null : "$$x_{1,2} = -\\frac{p}{2} \\pm \\sqrt{\\left(\\frac{p}{2}\\right)^2 - q}$$",
        quiz ? null : "Was setzt du für $p$ ein?",
      ]
    : [
        "*Test mode: this answer is canned.*",
        lastStudent?.hasFile ? "Thanks for the photo." : null,
        quiz
          ? "Next question: which two solutions does $x^2 - 6x + 5 = 0$ have?"
          : `Let's look at what is given${source ? ` [${source}]` : ""}. In $x^2 + px + q = 0$, what are $p$ and $q$ here?`,
        quiz ? null : "$$x_{1,2} = -\\frac{p}{2} \\pm \\sqrt{\\left(\\frac{p}{2}\\right)^2 - q}$$",
        quiz ? null : "What do you put in for $p$?",
      ];
  return [{ type: "text", text: lines.filter(Boolean).join("\n\n") }];
}

function structured(name: string | undefined, prompt: string): unknown {
  if (name === "document_summary") {
    const excerpt = prompt.split("DOCUMENT TEXT")[1]?.replace(/\s+/g, " ").trim().slice(0, 160) ?? "";
    return { summary: `Testmodus: ${excerpt}`, topic: "Quadratische Gleichungen" };
  }
  if (name === "session_notes") {
    const german = !/Write in: English/.test(prompt);
    const correct = (prompt.match(/graded correct/g) ?? []).length;
    const wrong = (prompt.match(/graded wrong/g) ?? []).length;
    return german
      ? {
          title: "Quadratische Gleichungen lösen",
          summary: "Du hast quadratische Gleichungen mit der kleinen Lösungsformel gelöst. (Testmodus)",
          topics: [
            {
              subject: "Mathematik",
              topic: "Quadratische Gleichungen",
              summary: "Die kleine Lösungsformel liefert zwei Lösungen. p und q liest man aus der Normalform ab.",
              understanding: 55,
              quiz_correct: correct,
              quiz_incorrect: wrong,
              mistakes: [
                {
                  description: "Beim Wurzelziehen wird die negative Lösung vergessen.",
                  example: "(x − 3)² = 4 wurde zu x − 3 = 2 statt x − 3 = ±2.",
                },
              ],
              repeated_note_ids: [...prompt.matchAll(/^- (N\d+) \([^)]*, mistake\)/gm)].map((match) => match[1]).slice(0, 1),
              resolved_note_ids: [],
              takeaways: ["Vor dem Einsetzen immer auf Normalform bringen."],
              open_questions: ["Was bedeutet eine negative Diskriminante?"],
              flashcards: [
                { question: "Wie lautet die kleine Lösungsformel?", answer: "x₁,₂ = −p/2 ± √((p/2)² − q)" },
                { question: "Wie viele Lösungen hat (x − 3)² = 4?", answer: "Zwei: x = 5 und x = 1." },
              ],
            },
          ],
          next_step: "Rechne drei Gleichungen, bei denen p negativ ist.",
        }
      : {
          title: "Solving quadratic equations",
          summary: "You solved quadratic equations with the pq formula. (Test mode)",
          topics: [
            {
              subject: "Maths",
              topic: "Quadratic equations",
              summary: "The pq formula gives two solutions. Read p and q off the normal form.",
              understanding: 55,
              quiz_correct: correct,
              quiz_incorrect: wrong,
              mistakes: [
                { description: "The negative root gets forgotten.", example: "(x − 3)² = 4 became x − 3 = 2 instead of x − 3 = ±2." },
              ],
              repeated_note_ids: [...prompt.matchAll(/^- (N\d+) \([^)]*, mistake\)/gm)].map((match) => match[1]).slice(0, 1),
              resolved_note_ids: [],
              takeaways: ["Always bring the equation into normal form first."],
              open_questions: ["What does a negative discriminant mean?"],
              flashcards: [
                { question: "What is the pq formula?", answer: "x₁,₂ = −p/2 ± √((p/2)² − q)" },
                { question: "How many solutions does (x − 3)² = 4 have?", answer: "Two: x = 5 and x = 1." },
              ],
            },
          ],
          next_step: "Solve three equations where p is negative.",
        };
  }
  return {};
}
