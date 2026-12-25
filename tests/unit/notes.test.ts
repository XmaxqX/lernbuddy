import { describe, expect, it } from "vitest";

import { buildAnalysisPrompt } from "@/lib/notes/analysis";
import { languageOf } from "@/lib/notes/job";
import { buildKnowledgeSummary } from "@/lib/notes/knowledge-summary";
import { updateMastery } from "@/lib/notes/mastery";
import { type ExistingNote, type ExistingTopic, type Finding, mergeProgress, planNotes } from "@/lib/notes/plan-notes";

describe("mastery", () => {
  const perfect = { understanding: 100, correct: 10, incorrect: 0 };

  it("can't be reached in one session, but in a few", () => {
    const first = updateMastery(null, perfect);
    expect(first).toMatchObject({ score: 75, trend: "practicing", sessions: 1 });
    expect(updateMastery(first, perfect)).toMatchObject({ score: 90, trend: "mastered", correct: 20, sessions: 2 });
  });

  it("starts as new, then becomes learning", () => {
    const first = updateMastery(null, { understanding: 30, correct: 0, incorrect: 0 });
    expect(first.trend).toBe("new");
    expect(updateMastery(first, { understanding: 40, correct: 0, incorrect: 0 }).trend).toBe("learning");
  });

  it("drops when answers are wrong, whatever the model thinks", () => {
    const before = { score: 80, correct: 10, incorrect: 0, sessions: 4 };
    const after = updateMastery(before, { understanding: 90, correct: 0, incorrect: 5 });
    expect(after.score).toBeLessThan(55);
    expect(after.incorrect).toBe(5);
  });

  it("stays between 0 and 100", () => {
    let mastery = updateMastery(null, { understanding: 900, correct: 0, incorrect: 0 });
    for (let i = 0; i < 20; i += 1) mastery = updateMastery(mastery, perfect);
    expect(mastery.score).toBeLessThanOrEqual(100);
    for (let i = 0; i < 20; i += 1) mastery = updateMastery(mastery, { understanding: -50, correct: 0, incorrect: 9 });
    expect(mastery.score).toBeGreaterThanOrEqual(0);
  });
});

const MATHS = "maths";
const finding = (change: Partial<Finding> = {}): Finding => ({
  subjectId: MATHS,
  topic: "Quadratische Gleichungen",
  summary: "Du kannst p und q ablesen.",
  understanding: 60,
  quiz_correct: 2,
  quiz_incorrect: 1,
  mistakes: [],
  repeatedNoteIds: [],
  resolvedNoteIds: [],
  takeaways: [],
  open_questions: [],
  flashcards: [],
  ...change,
});
const note = (change: Partial<ExistingNote> = {}): ExistingNote => ({
  id: "n1",
  subjectId: MATHS,
  topic: "Quadratische Gleichungen",
  type: "summary",
  content: "Alt.",
  occurrences: 1,
  resolved: false,
  edited: false,
  ...change,
});
const topic: ExistingTopic = { subjectId: MATHS, topic: "Quadratische Gleichungen", score: 40, correct: 1, incorrect: 3, sessions: 2 };

describe("planning what changes in the notes", () => {
  it("writes everything down for a new topic", () => {
    const changes = planNotes(
      [
        finding({
          mistakes: [{ description: "Vergisst die negative Lösung.", example: "x² = 4, also x = 2" }],
          takeaways: ["Immer auf Normalform bringen."],
          open_questions: ["Was ist eine Diskriminante?"],
          flashcards: [{ question: "pq-Formel?", answer: "−p/2 ± …" }],
        }),
      ],
      { notes: [], topics: [] },
    );
    expect(changes.notes_insert.map((item) => item.type)).toEqual(["summary", "mistake", "takeaway", "open_question"]);
    expect(changes.notes_update).toEqual([]);
    expect(changes.flashcards).toHaveLength(1);
    expect(changes.mastery[0]).toMatchObject({ topic: "Quadratische Gleichungen", previous_score: null, correct_count: 2, session_count: 1 });
  });

  it("updates the summary the tutor wrote", () => {
    const changes = planNotes([finding()], { notes: [note()], topics: [topic] });
    expect(changes.notes_update).toEqual([{ id: "n1", content: "Du kannst p und q ablesen." }]);
    expect(changes.notes_insert).toEqual([]);
  });

  it("never touches words the student edited, and adds new insights next to them", () => {
    const mine = note({ edited: true, content: "Meine eigenen Worte." });
    const first = planNotes([finding()], { notes: [mine], topics: [topic] });
    expect(first.notes_update).toEqual([]);
    expect(first.notes_insert).toMatchObject([{ type: "summary", content: "Du kannst p und q ablesen." }]);

    const appended = note({ id: "n2", content: "Du kannst p und q ablesen." });
    const second = planNotes([finding({ summary: "Jetzt klappt auch die Formel." })], { notes: [mine, appended], topics: [topic] });
    expect(second.notes_update).toEqual([{ id: "n2", content: "Jetzt klappt auch die Formel." }]);
    expect(second.notes_insert).toEqual([]);
  });

  it("counts a repeated mistake instead of writing it down again", () => {
    const old = note({ id: "m1", type: "mistake", content: "Vergisst die negative Lösung", occurrences: 2, resolved: true });
    const changes = planNotes(
      [finding({ mistakes: [{ description: "vergisst die negative Lösung.", example: "wieder" }], repeatedNoteIds: ["m1"] })],
      { notes: [old], topics: [topic] },
    );
    expect(changes.notes_insert.filter((item) => item.type === "mistake")).toEqual([]);
    expect(changes.notes_update).toEqual([{ id: "m1", occurrences: 3, resolved: false, example: "wieder" }]);
  });

  it("settles mistakes and questions, but nothing else and nothing unknown", () => {
    const changes = planNotes([finding({ summary: "", resolvedNoteIds: ["m1", "q1", "t1", "made-up"] })], {
      notes: [note({ id: "m1", type: "mistake" }), note({ id: "q1", type: "open_question" }), note({ id: "t1", type: "takeaway" })],
      topics: [topic],
    });
    expect(changes.notes_update).toEqual([
      { id: "m1", resolved: true },
      { id: "q1", resolved: true },
    ]);
  });

  it("recognises a topic under another spelling and keeps its name", () => {
    const changes = planNotes([finding({ topic: "quadratische  Gleichungen " }), finding({ topic: "Quadratische Gleichungen!" })], {
      notes: [],
      topics: [topic],
    });
    expect(changes.mastery).toHaveLength(1);
    expect(changes.mastery[0]).toMatchObject({ topic: "Quadratische Gleichungen", previous_score: 40, session_count: 3 });
  });

  it("finds the subject of a known topic when the model leaves it out", () => {
    expect(planNotes([finding({ subjectId: null })], { notes: [], topics: [topic] }).mastery[0].subject_id).toBe(MATHS);
  });

  it("keeps a talkative model in check", () => {
    const cards = Array.from({ length: 9 }, (_, i) => ({ question: `Frage ${i}`, answer: "x" }));
    const many = Array.from({ length: 12 }, (_, i) => finding({ topic: `Thema ${i}`, flashcards: cards.map((card) => ({ ...card, question: `${i} ${card.question}` })) }));
    const changes = planNotes(many, { notes: [], topics: [] });
    expect(changes.mastery).toHaveLength(6);
    expect(changes.flashcards).toHaveLength(10);
    expect(planNotes([finding({ topic: "  " })], { notes: [], topics: [] }).mastery).toEqual([]);
  });

  it("adds up progress when a chat is continued", () => {
    const row = (score: number, previous_score: number | null, name = "A") => ({ subject_id: MATHS, topic: name, score, previous_score });
    expect(mergeProgress([row(40, 20), row(10, null, "B")], [row(55, 40), row(30, null, "C")])).toEqual([
      row(55, 20),
      row(10, null, "B"),
      row(30, null, "C"),
    ]);
  });
});

describe("the knowledge profile", () => {
  const topics = [
    { subject: "Mathe", topic: "Brüche", score: 85, trend: "mastered" as const },
    { subject: "Mathe", topic: "Negative Zahlen", score: 32, trend: "learning" as const },
    { subject: null, topic: "Lerntechnik", score: 60, trend: "practicing" as const },
  ];

  it("puts weak spots first", () => {
    const text = buildKnowledgeSummary({
      topics,
      mistakes: [{ topic: "Negative Zahlen", content: "Verwechselt Vorzeichen", occurrences: 3 }],
      openQuestions: [],
      lastSession: { date: "2027-01-10", kind: "voice", summary: "Vorzeichen geübt.", nextStep: "Zwei Aufgaben rechnen." },
    });
    expect(text.indexOf("Negative Zahlen: 32")).toBeLessThan(text.indexOf("Lerntechnik: 60"));
    expect(text).toContain("Knows well: Mathe: Brüche");
    expect(text).toContain("Verwechselt Vorzeichen (3 times)");
    expect(text).toContain("Last session (call on 2027-01-10)");
  });

  it("is empty for a new student and never too long", () => {
    expect(buildKnowledgeSummary({ topics: [], mistakes: [], openQuestions: [], lastSession: null })).toBe("");
    const long = "sehr langer Satz ".repeat(60);
    const text = buildKnowledgeSummary({
      topics: Array.from({ length: 40 }, (_, i) => ({ subject: "Fach", topic: `Thema ${i} ${long.slice(0, 80)}`, score: i, trend: "new" as const })),
      mistakes: Array.from({ length: 20 }, () => ({ topic: long.slice(0, 100), content: long, occurrences: 1 })),
      openQuestions: Array.from({ length: 20 }, () => ({ topic: long.slice(0, 100), content: long })),
      lastSession: { date: "2027-01-10", kind: "chat", summary: long, nextStep: long },
    });
    expect(text.length).toBeLessThanOrEqual(2200);
    expect(text).toContain("Last session");
  });
});

describe("the prompt for the notes", () => {
  it("contains the session and what is known already", () => {
    const prompt = buildAnalysisPrompt({
      language: "de",
      kind: "chat",
      subject: "Mathe",
      subjects: ["Mathe"],
      topics: [{ subject: "Mathe", topic: "Brüche", score: 40, summary: "Kürzen klappt." }],
      openNotes: [{ ref: "N1", topic: "Brüche", type: "mistake", content: "Addiert Nenner" }],
      graded: [{ topic: "Brüche", question: "1/2 + 1/3?", correct: false }],
      earlierSummary: null,
      turns: [{ role: "student", text: "2/5?" }],
    });
    for (const part of ["Write in: German", "Mathe: Brüche (40/100)", "N1 (Brüche, mistake): Addiert Nenner", "graded wrong", "Student: 2/5?"]) {
      expect(prompt).toContain(part);
    }
  });

  it("follows the language that was really spoken", () => {
    expect(languageOf([{ text: "Warum ist das so und was mache ich mit dem Minus? Ich weiß es nicht, aber wir können es auf die andere Seite bringen." }], "en")).toBe("de");
    expect(languageOf([{ text: "Why is it that way and what do I do with the minus? I think that we can put it on the other side, but why?" }], "de")).toBe("en");
    expect(languageOf([{ text: "x = 5" }], "en")).toBe("en");
  });
});
