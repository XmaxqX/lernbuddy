export type Trend = "new" | "learning" | "practicing" | "mastered";

export interface Mastery {
  score: number;
  correct: number;
  incorrect: number;
  sessions: number;
}

export interface Evidence {
  /** How well the student understood the topic in this session, judged by the model, 0 to 100. */
  understanding: number;
  /** Graded answers in this session. */
  correct: number;
  incorrect: number;
}

const clamp = (value: number) => Math.min(100, Math.max(0, value));

/**
 * One session moves the score a bit, answers more than impressions. The first
 * session starts low on purpose: nothing is mastered after one good evening.
 */
export function updateMastery(before: Mastery | null, { understanding, correct, incorrect }: Evidence): Mastery & { trend: Trend } {
  const answers = correct + incorrect;
  // With five graded answers, they count for 70 % of the impression.
  const weight = Math.min(0.7, answers * 0.14);
  const impression = answers > 0 ? clamp(understanding) * (1 - weight) + ((100 * correct) / answers) * weight : clamp(understanding);
  const speed = Math.min(0.6, 0.3 + answers * 0.05);
  const score = Math.round(clamp(before ? before.score + speed * (impression - before.score) : impression * 0.75));
  const next = {
    score,
    correct: (before?.correct ?? 0) + correct,
    incorrect: (before?.incorrect ?? 0) + incorrect,
    sessions: (before?.sessions ?? 0) + 1,
  };
  return { ...next, trend: trendOf(next) };
}

export function trendOf({ score, sessions }: Pick<Mastery, "score" | "sessions">): Trend {
  if (score >= 80 && sessions >= 2) return "mastered";
  if (score >= 50) return "practicing";
  return sessions <= 1 ? "new" : "learning";
}
