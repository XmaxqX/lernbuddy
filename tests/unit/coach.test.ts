import { describe, expect, it } from "vitest";

import { nextStep } from "@/lib/coach/next-step";
import { coachQuestion, snoozeUntil } from "@/lib/coach/questions";
import { suggest } from "@/lib/coach/suggestions";
import type { CoachData, CoachTopic, PlanItem } from "@/lib/coach/types";

const TODAY = "2027-01-11"; // a Monday
const data = (change: Partial<CoachData> = {}): CoachData => ({ today: TODAY, topics: [], mistakes: [], exams: [], items: [], ...change });
const topic = (name: string, score: number, lastPracticed = "2027-01-10", subjectId: string | null = "maths"): CoachTopic => ({
  topic: name,
  score,
  subjectId,
  lastPracticed,
  trend: "learning",
});
const item = (change: Partial<PlanItem> = {}): PlanItem => ({
  id: "i1",
  topic: "Brüche",
  subjectId: "maths",
  examId: null,
  date: "2027-01-13",
  time: "16:00",
  status: "planned",
  updated: "2027-01-10",
  ...change,
});
const exam = (date: string, subjectId: string | null = "maths") => ({ id: `e-${date}`, title: "Mathe-Schularbeit", subjectId, date });

describe("suggestions", () => {
  it("spread the weakest topics over the days before an exam", () => {
    const result = suggest(
      data({
        topics: [topic("Terme", 70), topic("Brüche", 30), topic("Vokabeln", 10, "2027-01-10", "english"), topic("Potenzen", 95)],
        exams: [exam("2027-01-15")],
      }),
    );
    expect(result).toEqual([
      { topic: "Brüche", subjectId: "maths", examId: "e-2027-01-15", date: "2027-01-11", reason: "exam" },
      { topic: "Terme", subjectId: "maths", examId: "e-2027-01-15", date: "2027-01-12", reason: "exam" },
      { topic: "Vokabeln", subjectId: "english", examId: null, date: "2027-01-11", reason: "weak" },
    ]);
  });

  it("never plan past the exam, not even for tomorrow's", () => {
    const topics = [topic("A", 10, TODAY), topic("B", 20, TODAY), topic("C", 30, TODAY)];
    for (const { date } of suggest(data({ topics, exams: [exam("2027-01-12")] }))) expect(date <= "2027-01-12").toBe(true);
  });

  it("suggest preparing for an exam even if nothing is known about the subject", () => {
    expect(suggest(data({ exams: [exam("2027-01-20")] }))).toMatchObject([{ topic: "Mathe-Schularbeit", reason: "exam", date: TODAY }]);
    expect(suggest(data({ exams: [exam("2027-03-20")] }))).toEqual([]);
  });

  it("bring back mistakes that keep happening, but not a one-off", () => {
    const result = suggest(
      data({
        topics: [topic("Vorzeichen", 65)],
        mistakes: [
          { topic: "vorzeichen", subjectId: "maths", occurrences: 3 },
          { topic: "Klammern", subjectId: "maths", occurrences: 1 },
        ],
      }),
    );
    expect(result).toEqual([{ topic: "Vorzeichen", subjectId: "maths", examId: null, date: TODAY, reason: "mistake" }]);
  });

  it("wait a night after practising, and longer the better a topic sits", () => {
    expect(suggest(data({ topics: [topic("A", 20, TODAY)] }))).toMatchObject([{ date: "2027-01-12", reason: "weak" }]);
    expect(suggest(data({ topics: [topic("B", 60, "2027-01-09")] }))).toEqual([]);
    expect(suggest(data({ topics: [topic("B", 60, "2027-01-05")] }))).toMatchObject([{ date: TODAY, reason: "review" }]);
    expect(suggest(data({ topics: [topic("C", 90, "2027-01-05")] }))).toEqual([]);
    expect(suggest(data({ topics: [topic("C", 90, "2026-12-20")] }))).toMatchObject([{ reason: "review" }]);
  });

  it("leave out what is planned already or was turned down lately", () => {
    const topics = [topic("Brüche", 20)];
    expect(suggest(data({ topics, items: [item()] }))).toEqual([]);
    expect(suggest(data({ topics, items: [item({ status: "skipped", updated: "2027-01-05" })] }))).toEqual([]);
    expect(suggest(data({ topics, items: [item({ status: "skipped", updated: "2026-12-20" })] }))).toHaveLength(1);
    expect(suggest(data({ topics, items: [item({ status: "done" })] }))).toHaveLength(1);
  });
});

describe("the next step", () => {
  it("is what was planned for today, with the exam it belongs to", () => {
    const step = nextStep(
      data({ topics: [topic("Brüche", 55), topic("Terme", 5)], exams: [exam("2027-01-15")], items: [item({ date: TODAY }), item({ id: "i2", topic: "Später" })] }),
    );
    expect(step).toMatchObject({ topic: "Brüche", itemId: "i1", reason: "planned", exam: { inDays: 4 }, mode: "quiz" });
  });

  it("includes what was planned for yesterday and didn't happen", () => {
    expect(nextStep(data({ items: [item({ date: "2027-01-09" })] }))).toMatchObject({ itemId: "i1" });
  });

  it("is the weak spot for an exam if nothing is planned before that", () => {
    expect(nextStep(data({ topics: [topic("Terme", 30)], exams: [exam("2027-01-13")], items: [item({ date: "2027-01-19", subjectId: "english" })] }))).toMatchObject({
      topic: "Terme",
      itemId: null,
      reason: "exam",
      mode: "explainer",
    });
  });

  it("chooses the mode by mastery and by how close the exam is", () => {
    const mode = (score: number, date: string) => nextStep(data({ topics: [topic("X", score)], exams: [exam(date)] }))?.mode;
    expect(mode(20, "2027-01-12")).toBe("explainer");
    expect(mode(60, "2027-01-13")).toBe("exam_drill");
    expect(mode(60, "2027-01-20")).toBe("quiz");
    expect(nextStep(data({ items: [item()] }))?.mode).toBe("socratic");
  });

  it("is nothing for a new student", () => {
    expect(nextStep(data())).toBeNull();
  });
});

describe("the coach's question", () => {
  const now = new Date("2027-01-11T15:00:00Z");
  const ask = (change: Partial<CoachData>, place: "home" | "session", snooze = {}) => coachQuestion({ ...data(change), snooze, now }, place);

  it("asks for the one thing that is missing", () => {
    expect(ask({}, "session")).toBe("next_topic");
    expect(ask({ items: [item()] }, "session")).toBe("exam");
    expect(ask({ exams: [exam("2027-01-20")] }, "home")).toBe("study_time");
    expect(ask({}, "home")).toBe("exam");
    expect(ask({ items: [item()], exams: [exam("2027-01-20")] }, "session")).toBeNull();
    expect(ask({ items: [item()], exams: [exam("2027-01-20")] }, "home")).toBeNull();
  });

  it("respects 'not now': that question for a week, all others for the day", () => {
    const snooze = { exam: snoozeUntil(now) };
    expect(ask({}, "home", snooze)).toBeNull();
    const nextDay = new Date("2027-01-12T15:00:00Z");
    expect(coachQuestion({ ...data(), snooze, now: nextDay }, "home")).toBe("study_time");
    const nextWeek = new Date("2027-01-19T15:00:00Z");
    expect(coachQuestion({ ...data(), snooze, now: nextWeek }, "home")).toBe("exam");
  });
});
