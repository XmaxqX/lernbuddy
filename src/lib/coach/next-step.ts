import { daysUntil } from "../dates";
import type { LearningMode } from "../tutor/modes";
import { examFor, suggest } from "./suggestions";
import type { CoachData, CoachExam, SuggestionReason } from "./types";

export interface NextStep {
  topic: string;
  subjectId: string | null;
  /** The plan item this comes from. Null for a suggestion. */
  itemId: string | null;
  date: string | null;
  time: string | null;
  reason: SuggestionReason | "planned";
  exam: (CoachExam & { inDays: number }) | null;
  /** How to work on it: explained if it is still shaky, as a quiz if not, as a drill right before an exam. */
  mode: LearningMode;
}

/** One concrete thing to do now, for the greeting. Null for a student we know nothing about. */
export function nextStep(data: CoachData): NextStep | null {
  const { today, items } = data;
  const planned = items
    .filter((item) => item.status === "planned")
    // Due ones first, then the ones without a day, then the future.
    .sort((a, b) => rank(a.date, today) - rank(b.date, today) || (a.date ?? "").localeCompare(b.date ?? "") || (a.time ?? "").localeCompare(b.time ?? ""));
  const item = planned[0];
  const suggestion = suggest(data, 1)[0];

  // What the student planned for today or earlier counts most, then exams, then the rest of the plan.
  const due = item && item.date !== null && item.date <= today;
  const choice =
    item && (due || !suggestion || suggestion.reason !== "exam" || (item.date !== null && item.date <= suggestion.date))
      ? { topic: item.topic, subjectId: item.subjectId, examId: item.examId, itemId: item.id, date: item.date, time: item.time, reason: "planned" as const }
      : suggestion
        ? { ...suggestion, itemId: null, time: null }
        : null;
  if (!choice) return null;

  const exam = examFor(data.exams, choice.subjectId, choice.examId);
  const inDays = exam ? daysUntil(exam.date, today) : null;
  return {
    topic: choice.topic,
    subjectId: choice.subjectId,
    itemId: choice.itemId,
    date: choice.date,
    time: choice.time,
    reason: choice.reason,
    exam: exam && inDays !== null && inDays <= 21 ? { ...exam, inDays } : null,
    mode: modeFor(data.topics.find((topic) => topic.topic.toLowerCase() === choice.topic.toLowerCase())?.score ?? null, inDays),
  };
}

function rank(date: string | null, today: string): number {
  if (date === null) return 1;
  return date <= today ? 0 : 2;
}

function modeFor(score: number | null, daysToExam: number | null): LearningMode {
  if (score === null) return "socratic";
  if (score < 40) return "explainer";
  if (daysToExam !== null && daysToExam <= 3) return "exam_drill";
  return "quiz";
}
