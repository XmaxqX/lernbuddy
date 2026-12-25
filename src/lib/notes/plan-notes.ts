import type { Analysis } from "./analysis";
import { type Trend, updateMastery } from "./mastery";

export type NoteType = "summary" | "mistake" | "takeaway" | "open_question";

export interface ExistingNote {
  id: string;
  subjectId: string | null;
  topic: string;
  type: NoteType;
  content: string;
  occurrences: number;
  resolved: boolean;
  /** The student changed the words. They stay as they are. */
  edited: boolean;
}

export interface ExistingTopic {
  subjectId: string | null;
  topic: string;
  score: number;
  correct: number;
  incorrect: number;
  sessions: number;
}

type AnalysedTopic = Analysis["topics"][number];

/** One topic from the model, with its subject and note ids already looked up. */
export interface Finding extends Omit<AnalysedTopic, "subject" | "repeated_note_ids" | "resolved_note_ids"> {
  subjectId: string | null;
  repeatedNoteIds: string[];
  resolvedNoteIds: string[];
}

export interface TopicProgress {
  subject_id: string | null;
  topic: string;
  score: number;
  previous_score: number | null;
}

/** The part of the changes that commit_session_notes() in the database writes. */
export interface NoteChanges {
  notes_insert: { subject_id: string | null; topic: string; type: NoteType; content: string; example: string | null }[];
  notes_update: { id: string; content?: string; example?: string; occurrences?: number; resolved?: boolean }[];
  mastery: {
    subject_id: string | null;
    topic: string;
    score: number;
    previous_score: number | null;
    trend: Trend;
    correct_count: number;
    incorrect_count: number;
    session_count: number;
  }[];
  flashcards: { subject_id: string | null; topic: string; question: string; answer: string }[];
  progress: TopicProgress[];
}

const MAX_TOPICS = 6;
const MAX_CARDS_PER_SESSION = 10;

const clean = (text: string, max: number) => text.replace(/\s+/g, " ").trim().slice(0, max);
/** Close enough to be the same sentence. */
const key = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const count = (value: number) => (Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : 0);

/**
 * Decides what one session changes in the notes. Two rules matter most: words
 * the student edited are never overwritten, and the same thing is never written
 * down twice.
 */
export function planNotes(findings: Finding[], existing: { notes: ExistingNote[]; topics: ExistingTopic[] }): NoteChanges {
  const changes: NoteChanges = { notes_insert: [], notes_update: [], mastery: [], flashcards: [], progress: [] };
  const byId = new Map(existing.notes.map((note) => [note.id, note]));
  const updated = new Set<string>();
  const seenTopics = new Set<string>();
  const seenCards = new Set<string>();

  for (const finding of findings.slice(0, MAX_TOPICS)) {
    const name = clean(finding.topic, 120);
    if (!name) continue;
    const sameName = (topic: string) => key(topic) === key(name);
    // An existing topic keeps its name and subject, even if the model spelled it differently.
    const known =
      existing.topics.find((topic) => sameName(topic.topic) && topic.subjectId === finding.subjectId) ??
      (finding.subjectId === null ? existing.topics.find((topic) => sameName(topic.topic)) : undefined);
    const topic = known?.topic ?? name;
    const subjectId = known?.subjectId ?? finding.subjectId;
    const topicKey = `${subjectId}:${key(topic)}`;
    if (seenTopics.has(topicKey)) continue;
    seenTopics.add(topicKey);

    const notes = existing.notes.filter((note) => note.subjectId === subjectId && key(note.topic) === key(topic));
    const isNew = (type: NoteType, content: string) => !notes.some((note) => note.type === type && key(note.content) === key(content));
    const insert = (type: NoteType, text: string, example: string | null = null) => {
      const content = clean(text, 4000);
      if (!content || !isNew(type, content)) return;
      if (changes.notes_insert.some((note) => note.type === type && key(note.content) === key(content))) return;
      changes.notes_insert.push({ subject_id: subjectId, topic, type, content, example: example ? clean(example, 2000) : null });
    };

    // One living summary per topic. If the student rewrote it, new insights go into a second one.
    const summary = clean(finding.summary, 4000);
    const living = notes.find((note) => note.type === "summary" && !note.edited);
    if (summary && living) {
      if (key(living.content) !== key(summary)) changes.notes_update.push({ id: living.id, content: summary });
    } else {
      insert("summary", summary);
    }

    for (const mistake of finding.mistakes.slice(0, 4)) {
      const same = notes.find((note) => note.type === "mistake" && key(note.content) === key(mistake.description));
      if (!same) insert("mistake", mistake.description, mistake.example);
      else if (!updated.has(same.id)) {
        updated.add(same.id);
        changes.notes_update.push({ id: same.id, occurrences: same.occurrences + 1, resolved: false, example: clean(mistake.example, 2000) || undefined });
      }
    }
    for (const id of finding.repeatedNoteIds) {
      const note = byId.get(id);
      if (!note || note.type !== "mistake" || updated.has(id)) continue;
      updated.add(id);
      changes.notes_update.push({ id, occurrences: note.occurrences + 1, resolved: false });
    }
    for (const id of finding.resolvedNoteIds) {
      const note = byId.get(id);
      if (!note || updated.has(id) || (note.type !== "mistake" && note.type !== "open_question")) continue;
      updated.add(id);
      changes.notes_update.push({ id, resolved: true });
    }
    for (const text of finding.takeaways.slice(0, 2)) insert("takeaway", text);
    for (const text of finding.open_questions.slice(0, 2)) insert("open_question", text);

    for (const card of finding.flashcards.slice(0, 4)) {
      const question = clean(card.question, 1000);
      const answer = clean(card.answer, 2000);
      if (!question || !answer || seenCards.has(key(question)) || changes.flashcards.length >= MAX_CARDS_PER_SESSION) continue;
      seenCards.add(key(question));
      changes.flashcards.push({ subject_id: subjectId, topic, question, answer });
    }

    const after = updateMastery(known ?? null, {
      understanding: count(finding.understanding),
      correct: count(finding.quiz_correct),
      incorrect: count(finding.quiz_incorrect),
    });
    changes.mastery.push({
      subject_id: subjectId,
      topic,
      score: after.score,
      previous_score: known?.score ?? null,
      trend: after.trend,
      correct_count: after.correct,
      incorrect_count: after.incorrect,
      session_count: after.sessions,
    });
    changes.progress.push({ subject_id: subjectId, topic, score: after.score, previous_score: known?.score ?? null });
  }
  return changes;
}

/** A continued chat adds to the topics of its first part. */
export function mergeProgress(before: TopicProgress[], now: TopicProgress[]): TopicProgress[] {
  const same = (a: TopicProgress, b: TopicProgress) => a.subject_id === b.subject_id && key(a.topic) === key(b.topic);
  return [
    ...before.map((old) => {
      const latest = now.find((item) => same(item, old));
      return latest ? { ...latest, previous_score: old.previous_score } : old;
    }),
    ...now.filter((item) => !before.some((old) => same(item, old))),
  ];
}
