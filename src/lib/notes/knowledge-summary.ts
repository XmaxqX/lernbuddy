import type { Trend } from "./mastery";

export interface KnowledgeInput {
  topics: { subject: string | null; topic: string; score: number; trend: Trend }[];
  mistakes: { topic: string; content: string; occurrences: number }[];
  openQuestions: { topic: string; content: string }[];
  lastSession: { date: string; kind: "chat" | "voice"; summary: string; nextStep: string | null } | null;
}

const MAX = 2200;

/**
 * The short version of all notes that goes into every chat and call, so the
 * tutor remembers the student. Put together from the rows, without a model, so
 * a corrected or deleted note is gone from it at once.
 */
export function buildKnowledgeSummary({ topics, mistakes, openQuestions, lastSession }: KnowledgeInput): string {
  const name = (row: { subject: string | null; topic: string }) => (row.subject ? `${row.subject}: ${row.topic}` : row.topic);
  const weak = topics.filter((topic) => topic.score < 80).sort((a, b) => a.score - b.score);
  const strong = topics.filter((topic) => topic.score >= 80);
  const parts = [
    weak.length
      ? `Needs practice (mastery 0-100):\n${weak
          .slice(0, 8)
          .map((topic) => `- ${name(topic)}: ${topic.score} (${topic.trend})`)
          .join("\n")}`
      : null,
    strong.length ? `Knows well: ${strong.slice(0, 8).map(name).join("; ")}` : null,
    mistakes.length
      ? `Mistakes to watch for:\n${mistakes
          .slice(0, 6)
          .map((mistake) => `- ${mistake.topic}: ${shorten(mistake.content, 160)}${mistake.occurrences > 1 ? ` (${mistake.occurrences} times)` : ""}`)
          .join("\n")}`
      : null,
    openQuestions.length
      ? `Open questions:\n${openQuestions
          .slice(0, 4)
          .map((question) => `- ${question.topic}: ${shorten(question.content, 140)}`)
          .join("\n")}`
      : null,
    lastSession
      ? `Last session (${lastSession.kind === "voice" ? "call" : "chat"} on ${lastSession.date}): ${shorten(lastSession.summary, 400)}${
          lastSession.nextStep ? ` Suggested next step: ${shorten(lastSession.nextStep, 160)}` : ""
        }`
      : null,
  ].filter((part) => part !== null);

  // Drop whole sections from the end rather than cutting a sentence in half.
  while (parts.length > 1 && parts.join("\n\n").length > MAX) parts.splice(-2, 1);
  return parts.join("\n\n").slice(0, MAX);
}

function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max / 2))}…`;
}
