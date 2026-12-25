import { addDays, daysUntil } from "../dates";
import type { CoachData, CoachExam, CoachTopic, Suggestion } from "./types";

const EXAM_HORIZON_DAYS = 21;
const SKIP_PAUSE_DAYS = 14;
/** The better a topic sits, the longer it can rest. */
const REVIEW_AFTER_DAYS = { shaky: 5, solid: 14 };

const key = (topic: string) => topic.toLowerCase().replace(/\s+/g, " ").trim();
const later = (a: string, b: string) => (a > b ? a : b);

/**
 * What to practise next, from weak spots, repeated mistakes and exam dates.
 * Worked out fresh every time, so a suggestion is never out of date.
 */
export function suggest({ today, topics, mistakes, exams, items }: CoachData, max = 3): Suggestion[] {
  const taken = new Set(
    items
      .filter((item) => item.status === "planned" || (item.status === "skipped" && daysUntil(today, item.updated) < SKIP_PAUSE_DAYS))
      .map((item) => key(item.topic)),
  );
  const suggestions: Suggestion[] = [];
  const add = (suggestion: Suggestion) => {
    if (taken.has(key(suggestion.topic))) return;
    taken.add(key(suggestion.topic));
    suggestions.push(suggestion);
  };
  const byScore = [...topics].sort((a, b) => a.score - b.score);

  // 1. Exams: weakest topics first, one a day, the last one the day before.
  for (const exam of exams.filter((item) => daysUntil(item.date, today) <= EXAM_HORIZON_DAYS)) {
    const days = daysUntil(exam.date, today);
    const relevant = byScore.filter((topic) => topic.score < 80 && exam.subjectId !== null && topic.subjectId === exam.subjectId);
    const dayFor = (index: number) => addDays(today, Math.max(0, Math.min(index, days - 1)));
    relevant.slice(0, 3).forEach((topic, index) => {
      const day = later(dayFor(index), restedDay(topic, 1));
      add({ topic: topic.topic, subjectId: topic.subjectId, examId: exam.id, date: day <= exam.date ? day : exam.date, reason: "exam" });
    });
    // Nothing known about the subject yet: then the exam itself is the topic.
    if (!topics.some((topic) => topic.subjectId === exam.subjectId) && !items.some((item) => item.examId === exam.id && item.status !== "skipped")) {
      add({ topic: exam.title, subjectId: exam.subjectId, examId: exam.id, date: dayFor(0), reason: "exam" });
    }
  }

  // 2. Mistakes that keep coming back.
  for (const mistake of [...mistakes].filter((item) => item.occurrences >= 2).sort((a, b) => b.occurrences - a.occurrences)) {
    const topic = topics.find((item) => key(item.topic) === key(mistake.topic));
    add({
      topic: topic?.topic ?? mistake.topic,
      subjectId: topic?.subjectId ?? mistake.subjectId,
      examId: null,
      date: later(today, topic ? restedDay(topic, 1) : today),
      reason: "mistake",
    });
  }

  // 3. Weak topics, 4. topics that are due for a review.
  for (const topic of byScore) {
    if (topic.score < 50) {
      add({ topic: topic.topic, subjectId: topic.subjectId, examId: null, date: later(today, restedDay(topic, 1)), reason: "weak" });
      continue;
    }
    const due = restedDay(topic, topic.score < 80 ? REVIEW_AFTER_DAYS.shaky : REVIEW_AFTER_DAYS.solid);
    if (due <= addDays(today, 2)) add({ topic: topic.topic, subjectId: topic.subjectId, examId: null, date: later(today, due), reason: "review" });
  }

  const order = { exam: 0, mistake: 1, weak: 2, review: 3 };
  return suggestions.sort((a, b) => order[a.reason] - order[b.reason] || a.date.localeCompare(b.date)).slice(0, max);
}

/** Memory needs a night in between. */
function restedDay(topic: CoachTopic, days: number): string {
  return addDays(topic.lastPracticed, days);
}

/** The next exam in a subject, for "exam on Friday". */
export function examFor(exams: CoachExam[], subjectId: string | null, examId: string | null): CoachExam | null {
  return exams.find((exam) => exam.id === examId) ?? (subjectId ? (exams.find((exam) => exam.subjectId === subjectId) ?? null) : null);
}
