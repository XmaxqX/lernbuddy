import type { LanguageModelV4, LanguageModelV4CallOptions, LanguageModelV4Content, LanguageModelV4StreamPart } from "@ai-sdk/provider";

import { createMockModel as createCannedModel } from "../../src/lib/ai/mock-model";
import { freeModel } from "./free-ai";
import { session } from "./session";

/**
 * The tutor of the demo. Everything around it is the real app: streaming,
 * modes, sources, scores. If the visitor agreed, a real AI gets the app's real
 * instructions. Otherwise the words are prepared, one little lesson on
 * quadratic equations per learning mode, and the first answer says so.
 */
export function createMockModel(modelId: string): LanguageModelV4 {
  const canned = createCannedModel(modelId);
  return {
    ...canned,
    async doGenerate(options) {
      // The call is always prepared, so its notes are, too.
      if (session.tutor === "ai" && !/^Session: voice call/m.test(promptText(options))) return freeModel.doGenerate(options);
      const result = await canned.doGenerate(options);
      if (options.responseFormat?.type !== "json") return result;
      const notes = structured(options.responseFormat.name, promptText(options));
      return notes ? { ...result, content: [{ type: "text", text: JSON.stringify(notes) }] } : result;
    },
    async doStream(options) {
      if (session.tutor === "ai") return freeModel.doStream(options);
      return { stream: speak(reply(options)) };
    },
  };
}

function speak(content: LanguageModelV4Content[]): ReadableStream<LanguageModelV4StreamPart> {
  const calls = content.some((part) => part.type === "tool-call");
  return new ReadableStream({
    async start(controller) {
      controller.enqueue({ type: "stream-start", warnings: [] });
      await pause(calls ? 200 : 700);
      for (const part of content) {
        if (part.type === "tool-call") controller.enqueue(part);
        if (part.type !== "text") continue;
        controller.enqueue({ type: "text-start", id: "text" });
        for (const word of part.text.split(/(?<=\s)/)) {
          controller.enqueue({ type: "text-delta", id: "text", delta: word });
          await pause(28);
        }
        controller.enqueue({ type: "text-end", id: "text" });
      }
      controller.enqueue({
        type: "finish",
        finishReason: { unified: calls ? "tool-calls" : "stop", raw: undefined },
        usage: {
          inputTokens: { total: 3200, noCache: 3200, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 140, text: 140, reasoning: undefined },
        },
      });
      controller.close();
    },
  });
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function promptText({ prompt }: LanguageModelV4CallOptions): string {
  return prompt.map((message) => (typeof message.content === "string" ? message.content : textOf(message.content))).join("\n");
}

const textOf = (parts: readonly { type: string }[]) =>
  parts.map((part) => (part.type === "text" && "text" in part ? String(part.text) : "")).join("\n");

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

function reply(options: LanguageModelV4CallOptions): LanguageModelV4Content[] {
  const system = options.prompt.flatMap((message) => (message.role === "system" ? message.content : [])).join("\n");
  const talk = options.prompt.filter((message) => message.role !== "system");
  const texts = script[/Current language: English/.test(system) ? "en" : "de"];
  const mode = /Current mode: ([^\n]+)/.exec(system)?.[1] ?? "";
  // The lesson is about maths, so only the maths script is a source for it.
  const source = /\[(\d+)\] "[^"\n]*Mathe/.exec(system.split("MATERIAL EXCERPTS")[1] ?? "")?.[1];
  const tutorTurns = talk.flatMap((message) => (message.role === "assistant" ? textOf(message.content) : [])).filter(Boolean);
  const opening = tutorTurns.length === 0;
  const photo = talk.at(-1)?.role === "user" && (talk.at(-1)?.content as { type: string }[]).some((part) => part.type === "file");
  const text = (value: string): LanguageModelV4Content[] => [
    { type: "text", text: [opening ? texts.note : "", photo ? texts.photo : "", value.replace(" [1]", source ? ` [${source}]` : "")].filter(Boolean).join("\n\n") },
  ];

  if (/^(Quiz|Exam)/.test(mode)) {
    const exam = mode.startsWith("Exam");
    const last = tutorTurns.at(-1) ?? "";
    const position = texts.tasks.findIndex((task) => last.includes(task.question));
    const task = texts.tasks[position];
    const answer = textOf((talk.findLast((message) => message.role === "user")?.content ?? []) as { type: string }[]);
    const next = texts.tasks[(position + 1) % texts.tasks.length];
    const ask = (question: string, number: number) => (exam ? texts.examTask(number, texts.tasks.length, question) : question);
    if (!task) return text(`${exam ? texts.examStart : texts.quizStart}\n\n${ask(next.question, 1)}`);

    const correct = task.accepts(answer);
    if (talk.at(-1)?.role === "user") {
      const input = JSON.stringify({ topic: texts.topic, question: task.question, correct });
      return [{ type: "tool-call", toolCallId: `answer_${talk.length}`, toolName: "record_answer", input }];
    }
    const praise = texts.praise[position % texts.praise.length];
    const feedback = correct ? praise : `${texts.notQuite} ${task.solution}`;
    if (exam && position === texts.tasks.length - 1) return text(`${feedback}\n\n${texts.examEnd}`);
    return text(`${feedback}\n\n${position === texts.tasks.length - 1 ? texts.again : ""}${ask(next.question, position + 2)}`);
  }

  const lesson = mode.startsWith("Step") ? texts.explainer : mode.startsWith("Teach") ? texts.teachBack : texts.socratic;
  return text(lesson[tutorTurns.length % lesson.length]);
}

const has = (answer: string, ...numbers: number[]) =>
  numbers.every((number) => new RegExp(`(?<![\\d.,])${number < 0 ? "[-−–]\\s*" : ""}${Math.abs(number)}(?![\\d])`).test(answer));
const FORMULA = "$$x_{1,2} = -\\frac{p}{2} \\pm \\sqrt{\\left(\\frac{p}{2}\\right)^2 - q}$$";

const script = {
  de: {
    topic: "Quadratische Gleichungen",
    note: "*Demo: Hier antwortet keine echte KI. Egal, was du schreibst, es geht um quadratische Gleichungen.*",
    photo: "Danke für das Foto.",
    socratic: [
      "Schauen wir zuerst, was gegeben ist [1]. In Normalform sieht eine quadratische Gleichung so aus:\n\n$$x^2 + px + q = 0$$\n\nNehmen wir $x^2 - 6x + 5 = 0$. Was ist hier $p$ und was ist $q$?",
      `Damit können wir arbeiten: $p = -6$ und $q = 5$. Das Minus gehört zu $p$ dazu, das übersehen viele.\n\nJetzt kommt die kleine Lösungsformel:\n\n${FORMULA}\n\nWas steht unter der Wurzel, wenn du einsetzt?`,
      "Unter der Wurzel steht $9 - 5 = 4$, und $\\sqrt{4} = 2$. Du bist fast fertig.\n\nSchau dir das $\\pm$ in der Formel an: Welche zwei Zahlen kommen heraus?",
      "Genau, $x_1 = 3 + 2 = 5$ und $x_2 = 3 - 2 = 1$.\n\nMach die Probe mit dem Satz von Vieta: $x_1 + x_2$ soll $-p$ ergeben, $x_1 \\cdot x_2$ soll $q$ ergeben. Passt das?",
      "Passt: $5 + 1 = 6$ und $5 \\cdot 1 = 5$. Das hast du dir selbst erarbeitet.\n\nVersuch die nächste allein: $x^2 + 4x - 12 = 0$. Womit fängst du an?",
      "Guter Anfang. Hier ist $p = 4$ und $q = -12$, unter der Wurzel steht also $4 + 12 = 16$. Wie lauten die beiden Lösungen?",
    ],
    explainer: [
      `Gern, Schritt für Schritt [1]:\n\n1. **Normalform herstellen.** Vor $x^2$ darf keine Zahl stehen, rechts steht $0$.\n2. **$p$ und $q$ ablesen**, mit Vorzeichen.\n3. **In die Formel einsetzen.**\n4. **Beide Lösungen aufschreiben**, einmal mit $+$ und einmal mit $-$.\n\n${FORMULA}\n\n**Beispiel:** Aus $2x^2 - 12x + 10 = 0$ wird $x^2 - 6x + 5 = 0$. Also $x_{1,2} = 3 \\pm \\sqrt{9 - 5} = 3 \\pm 2$.\n\nMacht das Sinn? Dann sag mir: Warum darf ich die ganze Gleichung durch $2$ teilen?`,
      "Unter der Wurzel entscheidet sich, wie viele Lösungen es gibt:\n\n| Unter der Wurzel | Lösungen | Die Parabel |\n|---|---|---|\n| größer als 0 | zwei | schneidet die x-Achse zweimal |\n| genau 0 | eine | berührt sie |\n| kleiner als 0 | keine | trifft sie nicht |\n\nWelcher Fall ist $x^2 + 2x + 1 = 0$?",
      "Unter der Wurzel steht $1 - 1 = 0$, also gibt es genau eine Lösung: $x = -1$. Die Parabel berührt dort die x-Achse.\n\nAls Nächstes käme der Satz von Vieta, damit prüfst du Lösungen im Kopf. Soll ich ihn erklären, oder rechnest du lieber zuerst zwei Aufgaben?",
    ],
    teachBack: [
      "Jetzt bist du dran: Erklär mir quadratische Gleichungen so, als hätte ich noch nie davon gehört. Was ist daran eigentlich quadratisch?",
      "Ah, verstanden. Aber warum gibt es da zwei Lösungen und nicht nur eine? Kannst du mir ein Beispiel geben?",
      "Das Beispiel hilft mir. Eine Sache ist noch unklar: Was passiert, wenn unter der Wurzel etwas Negatives steht?",
      "Gut erklärt! Verstanden habe ich, was $p$ und $q$ sind und warum es zwei Lösungen gibt.\n\nEine Lücke ist mir aufgefallen: Du hast nicht gesagt, dass vor $x^2$ keine Zahl stehen darf. Ein einfacher Satz dafür: *Erst durch die Zahl vor $x^2$ teilen, dann ablesen.*\n\nMagst du alles nochmal in einem Satz zusammenfassen?",
    ],
    quizStart: "Los geht's, eine Frage nach der anderen.",
    examStart: "Prüfungstraining: fünf Aufgaben, die Zeit läuft mit. Hinweise gibt es erst am Ende.",
    examTask: (number: number, total: number, question: string) => `**Aufgabe ${number} von ${total}**\n\n${question}`,
    examEnd: "**Das war die letzte Aufgabe.** Dein Ergebnis steht oben. Tippe auf „Fertig“, dann schreibe ich dir auf, was sitzt und was du dir nochmal anschauen solltest.",
    again: "Noch eine Runde. ",
    praise: ["Genau!", "Stimmt.", "Richtig, sauber überlegt.", "Ja, sehr gut.", "Perfekt."],
    notQuite: "Nicht ganz.",
    tasks: [
      {
        question: "Welche zwei Lösungen hat $x^2 - 6x + 5 = 0$?",
        solution: "Mit $p = -6$ und $q = 5$ ist $x_{1,2} = 3 \\pm \\sqrt{9 - 5} = 3 \\pm 2$, also $5$ und $1$.",
        accepts: (answer: string) => has(answer, 1, 5),
      },
      {
        question: "Wie viele reelle Lösungen hat $x^2 + 2x + 5 = 0$?",
        solution: "Unter der Wurzel steht $1 - 5 = -4$. Aus einer negativen Zahl gibt es keine reelle Wurzel, also keine Lösung.",
        accepts: (answer: string) => /kein|null|nicht/i.test(answer) || has(answer, 0),
      },
      {
        question: "Löse $x^2 = 49$.",
        solution: "Auch $(-7)^2$ ergibt $49$. Richtig ist $x = \\pm 7$.",
        accepts: (answer: string) => /(±|\+\/-|\+-|plus.?minus)\s*7/i.test(answer) || has(answer, 7, -7),
      },
      {
        question: "Eine Gleichung $x^2 + px + q = 0$ hat die Lösungen $2$ und $3$. Wie groß sind $p$ und $q$?",
        solution: "Nach Vieta ist $p = -(2 + 3) = -5$ und $q = 2 \\cdot 3 = 6$.",
        accepts: (answer: string) => has(answer, -5, 6),
      },
      {
        question: "Wo liegt der Scheitel von $y = (x - 3)^2 + 1$?",
        solution: "Den Scheitel liest du direkt ab, beim $x$ mit umgedrehtem Vorzeichen: $S(3 \\mid 1)$.",
        accepts: (answer: string) => has(answer, 3, 1) && !has(answer, -3),
      },
    ],
  },
  en: {
    topic: "Quadratic equations",
    note: "*Demo: no real AI is answering here. Whatever you write, it is about quadratic equations.*",
    photo: "Thanks for the photo.",
    socratic: [
      "Let's first look at what is given [1]. In normal form a quadratic equation looks like this:\n\n$$x^2 + px + q = 0$$\n\nTake $x^2 - 6x + 5 = 0$. What are $p$ and $q$ here?",
      `We can work with that: $p = -6$ and $q = 5$. The minus belongs to $p$, many people miss that.\n\nNow the pq formula:\n\n${FORMULA}\n\nWhat do you get under the root?`,
      "Under the root there is $9 - 5 = 4$, and $\\sqrt{4} = 2$. You're nearly there.\n\nLook at the $\\pm$ in the formula: which two numbers do you get?",
      "Exactly, $x_1 = 3 + 2 = 5$ and $x_2 = 3 - 2 = 1$.\n\nCheck it with Vieta's formulas: $x_1 + x_2$ should give $-p$, and $x_1 \\cdot x_2$ should give $q$. Does it work?",
      "It does: $5 + 1 = 6$ and $5 \\cdot 1 = 5$. You worked that out yourself.\n\nTry the next one alone: $x^2 + 4x - 12 = 0$. Where do you start?",
      "Good start. Here $p = 4$ and $q = -12$, so under the root there is $4 + 12 = 16$. What are the two solutions?",
    ],
    explainer: [
      `Sure, step by step [1]:\n\n1. **Bring it into normal form.** No number in front of $x^2$, and $0$ on the right.\n2. **Read off $p$ and $q$**, including the signs.\n3. **Put them into the formula.**\n4. **Write down both solutions**, once with $+$ and once with $-$.\n\n${FORMULA}\n\n**Example:** $2x^2 - 12x + 10 = 0$ becomes $x^2 - 6x + 5 = 0$. So $x_{1,2} = 3 \\pm \\sqrt{9 - 5} = 3 \\pm 2$.\n\nDoes that make sense? Then tell me: why may I divide the whole equation by $2$?`,
      "What is under the root decides how many solutions there are:\n\n| Under the root | Solutions | The parabola |\n|---|---|---|\n| more than 0 | two | crosses the x-axis twice |\n| exactly 0 | one | touches it |\n| less than 0 | none | misses it |\n\nWhich case is $x^2 + 2x + 1 = 0$?",
      "Under the root there is $1 - 1 = 0$, so there is exactly one solution: $x = -1$. The parabola touches the x-axis there.\n\nNext would be Vieta's formulas, to check solutions in your head. Shall I explain them, or would you rather solve two exercises first?",
    ],
    teachBack: [
      "Your turn: explain quadratic equations to me as if I had never heard of them. What is quadratic about them?",
      "Ah, I see. But why are there two solutions and not just one? Can you give me an example?",
      "The example helps. One thing is still unclear to me: what happens if there is something negative under the root?",
      "Well explained! I understood what $p$ and $q$ are and why there are two solutions.\n\nI noticed one gap: you didn't say that there must be no number in front of $x^2$. A simple sentence for that: *First divide by the number in front of $x^2$, then read off.*\n\nCan you sum it all up in one sentence?",
    ],
    quizStart: "Let's go, one question at a time.",
    examStart: "Exam training: five tasks, and the clock is running. Hints come at the end.",
    examTask: (number: number, total: number, question: string) => `**Task ${number} of ${total}**\n\n${question}`,
    examEnd: '**That was the last task.** Your result is at the top. Tap "Finish" and I\'ll write down what sticks and what you should look at again.',
    again: "Another round. ",
    praise: ["Exactly!", "That's right.", "Correct, well thought through.", "Yes, very good.", "Perfect."],
    notQuite: "Not quite.",
    tasks: [
      {
        question: "Which two solutions does $x^2 - 6x + 5 = 0$ have?",
        solution: "With $p = -6$ and $q = 5$ you get $x_{1,2} = 3 \\pm \\sqrt{9 - 5} = 3 \\pm 2$, so $5$ and $1$.",
        accepts: (answer: string) => has(answer, 1, 5),
      },
      {
        question: "How many real solutions does $x^2 + 2x + 5 = 0$ have?",
        solution: "Under the root there is $1 - 5 = -4$. A negative number has no real root, so there is no solution.",
        accepts: (answer: string) => /\bno|none|zero/i.test(answer) || has(answer, 0),
      },
      {
        question: "Solve $x^2 = 49$.",
        solution: "$(-7)^2$ is $49$ as well. The answer is $x = \\pm 7$.",
        accepts: (answer: string) => /(±|\+\/-|\+-|plus.?minus)\s*7/i.test(answer) || has(answer, 7, -7),
      },
      {
        question: "An equation $x^2 + px + q = 0$ has the solutions $2$ and $3$. What are $p$ and $q$?",
        solution: "By Vieta, $p = -(2 + 3) = -5$ and $q = 2 \\cdot 3 = 6$.",
        accepts: (answer: string) => has(answer, -5, 6),
      },
      {
        question: "Where is the vertex of $y = (x - 3)^2 + 1$?",
        solution: "You can read it off directly, with the sign of $x$ turned around: $S(3 \\mid 1)$.",
        accepts: (answer: string) => has(answer, 3, 1) && !has(answer, -3),
      },
    ],
  },
};

// ---------------------------------------------------------------------------
// Notes after a session
// ---------------------------------------------------------------------------

function structured(name: string | undefined, prompt: string): object | null {
  // Uploaded files get no invented description.
  if (name === "document_summary") return { summary: "", topic: "" };
  if (name !== "session_notes") return null;
  const english = /Write in: English/.test(prompt);
  // Only the call is about negative numbers, and only in its transcript.
  const call = /minus mal minus|minus times minus/i.test(prompt.slice(-6000));
  const count = (result: string) => (prompt.match(new RegExp(`graded ${result}`, "g")) ?? []).length;
  const [correct, wrong] = [count("correct"), count("wrong")];
  const topic = call ? negativeNumbers[english ? "en" : "de"] : quadraticEquations[english ? "en" : "de"];
  const repeated = [...prompt.matchAll(/^- (N\d+) \([^)]*, mistake\)[^\n]*(?:negative|Wurzel|root)/gim)].map((match) => match[1]).slice(0, 1);
  return {
    title: topic.title,
    summary: topic.about,
    next_step: topic.nextStep,
    topics: [
      {
        ...topic.topic,
        understanding: wrong > correct ? 45 : 78,
        quiz_correct: correct,
        quiz_incorrect: wrong,
        mistakes: repeated.length > 0 && !call ? [] : topic.topic.mistakes,
        repeated_note_ids: call ? [] : repeated,
        resolved_note_ids: [],
      },
    ],
  };
}

const quadraticEquations = {
  de: {
    title: "Quadratische Gleichungen lösen",
    about: "Du hast Gleichungen mit der kleinen Lösungsformel gelöst und die Ergebnisse mit Vieta geprüft. Beim Einsetzen warst du sicher, beim Vorzeichen lohnt sich ein zweiter Blick.",
    nextStep: "Rechne drei Gleichungen, bei denen $p$ negativ ist.",
    topic: {
      subject: "Mathematik",
      topic: "Quadratische Gleichungen",
      summary: "Die kleine Lösungsformel liefert bis zu zwei Lösungen. $p$ und $q$ liest man aus der Normalform ab, mit Vorzeichen.",
      mistakes: [{ description: "Beim Wurzelziehen fehlt die negative Lösung.", example: "$(x-3)^2 = 4$ wurde zu $x - 3 = 2$ statt $x - 3 = \\pm 2$." }],
      takeaways: ["Mit Vieta prüfst du beide Lösungen im Kopf."],
      open_questions: [],
      flashcards: [{ question: "Wie prüfst du zwei Lösungen mit dem Satz von Vieta?", answer: "$x_1 + x_2 = -p$ und $x_1 \\cdot x_2 = q$" }],
    },
  },
  en: {
    title: "Solving quadratic equations",
    about: "You solved equations with the pq formula and checked the results with Vieta. You were confident putting numbers in, the signs deserve a second look.",
    nextStep: "Solve three equations where $p$ is negative.",
    topic: {
      subject: "Mathematik",
      topic: "Quadratic equations",
      summary: "The pq formula gives up to two solutions. Read $p$ and $q$ off the normal form, including the signs.",
      mistakes: [{ description: "The negative root gets forgotten.", example: "$(x-3)^2 = 4$ became $x - 3 = 2$ instead of $x - 3 = \\pm 2$." }],
      takeaways: ["With Vieta you can check both solutions in your head."],
      open_questions: [],
      flashcards: [{ question: "How do you check two solutions with Vieta?", answer: "$x_1 + x_2 = -p$ and $x_1 \\cdot x_2 = q$" }],
    },
  },
};

const negativeNumbers = {
  de: {
    title: "Warum minus mal minus plus ergibt",
    about: "Du hast mit Schulden als Bild selbst herausgefunden, warum minus mal minus plus ergibt, und die Regel gleich angewendet.",
    nextStep: "Rechne drei Aufgaben mit negativen Zahlen und sag dir das Vorzeichen vorher laut.",
    topic: {
      subject: "Mathematik",
      topic: "Negative Zahlen",
      summary: "Schulden, die jemand wegnimmt, machen dich reicher. Genauso wird aus minus mal minus plus.",
      mistakes: [{ description: "Das Vorzeichen kommt manchmal erst im zweiten Anlauf.", example: "Bei $(-4) \\cdot (-5)$ zuerst $-20$ gesagt, dann auf $+20$ verbessert." }],
      takeaways: ["Zweimal das Vorzeichen umdrehen bringt dich zurück zu plus."],
      open_questions: [],
      flashcards: [
        { question: "Warum ist minus mal minus plus?", answer: "Weil das Vorzeichen zweimal umgedreht wird. Wie Schulden, die jemand wegnimmt." },
        { question: "$(-4) \\cdot (-5) = {}$?", answer: "$+20$" },
      ],
    },
  },
  en: {
    title: "Why minus times minus is plus",
    about: "Using debts as a picture, you worked out yourself why minus times minus is plus, and used the rule right away.",
    nextStep: "Solve three exercises with negative numbers and say the sign out loud first.",
    topic: {
      subject: "Mathematik",
      topic: "Negative numbers",
      summary: "Debts that someone takes away make you richer. In the same way, minus times minus becomes plus.",
      mistakes: [{ description: "The sign sometimes needs a second try.", example: "For $(-4) \\cdot (-5)$ first said $-20$, then corrected it to $+20$." }],
      takeaways: ["Turning the sign around twice brings you back to plus."],
      open_questions: [],
      flashcards: [
        { question: "Why is minus times minus plus?", answer: "Because the sign is turned around twice. Like debts that someone takes away." },
        { question: "$(-4) \\cdot (-5) = {}$?", answer: "$+20$" },
      ],
    },
  },
};
