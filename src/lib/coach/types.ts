import type { Trend } from "../notes/mastery";

/** All dates are calendar days in the student's time zone, YYYY-MM-DD. */

export interface CoachTopic {
  subjectId: string | null;
  topic: string;
  score: number;
  trend: Trend;
  lastPracticed: string;
}

export interface CoachMistake {
  subjectId: string | null;
  topic: string;
  occurrences: number;
}

export interface CoachExam {
  id: string;
  title: string;
  subjectId: string | null;
  date: string;
}

export interface PlanItem {
  id: string;
  topic: string;
  subjectId: string | null;
  examId: string | null;
  /** Null: planned, but without a day yet. */
  date: string | null;
  time: string | null;
  status: "planned" | "done" | "skipped";
  updated: string;
}

export interface CoachData {
  today: string;
  topics: CoachTopic[];
  /** Mistakes that are not settled yet. */
  mistakes: CoachMistake[];
  /** Today or later, soonest first. */
  exams: CoachExam[];
  items: PlanItem[];
}

export type SuggestionReason = "weak" | "mistake" | "exam" | "review";

export interface Suggestion {
  topic: string;
  subjectId: string | null;
  examId: string | null;
  date: string;
  reason: SuggestionReason;
}

/** The planning questions. Never more than one at a time. */
export const COACH_QUESTIONS = ["next_topic", "exam", "study_time"] as const;
export type CoachQuestion = (typeof COACH_QUESTIONS)[number];
