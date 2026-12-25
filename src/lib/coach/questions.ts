import { type CoachData, COACH_QUESTIONS, type CoachQuestion } from "./types";

/** Per question: the time until which it stays quiet. */
export type Snooze = Partial<Record<CoachQuestion, string>>;

export const SNOOZE_DAYS = 7;

interface Situation extends Pick<CoachData, "today" | "exams" | "items"> {
  snooze: Snooze;
  now: Date;
}

/**
 * The one planning question that would help most right now, or none. "Not now"
 * silences that question for a week and all others for the rest of the day.
 */
export function coachQuestion({ today, exams, items, snooze, now }: Situation, place: "home" | "session"): CoachQuestion | null {
  const quiet = (question: CoachQuestion) => Date.parse(snooze[question] ?? "") > now.getTime();
  if (COACH_QUESTIONS.some((question) => quiet(question) && askedToday(snooze[question], now))) return null;

  const upcoming = items.some((item) => item.status === "planned" && (item.date === null || item.date >= today));
  const wanted: CoachQuestion[] = [];
  if (place === "session") {
    if (!upcoming) wanted.push("next_topic");
    if (exams.length === 0) wanted.push("exam");
  } else {
    if (exams.length === 0) wanted.push("exam");
    if (!upcoming) wanted.push("study_time");
  }
  return wanted.find((question) => !quiet(question)) ?? null;
}

/** "Not now" sets the end to a week later, so its start is known too. */
function askedToday(until: string | undefined, now: Date): boolean {
  const start = Date.parse(until ?? "") - SNOOZE_DAYS * 86_400_000;
  return now.getTime() - start < 12 * 3_600_000;
}

export function snoozeUntil(now: Date): string {
  return new Date(now.getTime() + SNOOZE_DAYS * 86_400_000).toISOString();
}
