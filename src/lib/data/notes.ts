import "server-only";

import type { Trend } from "../notes/mastery";
import { createClient } from "../supabase/server";

export interface NoteView {
  id: string;
  type: "summary" | "mistake" | "takeaway" | "open_question";
  content: string;
  example: string | null;
  occurrences: number;
  resolved: boolean;
  edited: boolean;
}

export interface CardView {
  id: string;
  subjectId: string | null;
  topic: string;
  question: string;
  answer: string;
  dueAt: string;
}

export interface TopicView {
  topic: string;
  mastery: { score: number; trend: Trend; correct: number; incorrect: number } | null;
  notes: NoteView[];
  cards: CardView[];
}

export interface SubjectOverview {
  subjectId: string | null;
  topics: number;
  /** Mean of the topics' scores. */
  score: number | null;
}

/** One line per subject that has notes, for the shelf of exercise books. */
export async function listNoteSubjects(): Promise<SubjectOverview[]> {
  const supabase = await createClient();
  const [mastery, notes] = await Promise.all([
    supabase.from("topic_mastery").select("subject_id, topic, score").limit(1000),
    supabase.from("study_notes").select("subject_id, topic").limit(2000),
  ]);
  const error = mastery.error ?? notes.error;
  if (error) throw error;
  const subjects = new Map<string | null, { topics: Set<string>; scores: number[] }>();
  const entry = (id: string | null) => {
    const found = subjects.get(id) ?? { topics: new Set<string>(), scores: [] };
    subjects.set(id, found);
    return found;
  };
  for (const row of mastery.data ?? []) {
    entry(row.subject_id).topics.add(row.topic.toLowerCase());
    entry(row.subject_id).scores.push(row.score);
  }
  for (const row of notes.data ?? []) entry(row.subject_id).topics.add(row.topic.toLowerCase());
  return [...subjects].map(([subjectId, { topics, scores }]) => ({
    subjectId,
    topics: topics.size,
    score: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null,
  }));
}

/** Everything about one subject, weakest topics first. */
export async function listTopics(subjectId: string | null): Promise<TopicView[]> {
  const supabase = await createClient();
  const mine = <T extends { eq(column: string, value: string): T; is(column: string, value: null): T }>(query: T): T =>
    subjectId ? query.eq("subject_id", subjectId) : query.is("subject_id", null);
  const [mastery, notes, cards] = await Promise.all([
    mine(supabase.from("topic_mastery").select("topic, score, trend, correct_count, incorrect_count")),
    mine(supabase.from("study_notes").select("id, topic, type, content, example, occurrences, resolved, edited_at")).order("created_at"),
    mine(supabase.from("flashcards").select("id, subject_id, topic, question, answer, due_at")).order("created_at"),
  ]);
  const error = mastery.error ?? notes.error ?? cards.error;
  if (error) throw error;

  const topics = new Map<string, TopicView>();
  const entry = (topic: string) => {
    const found = topics.get(topic.toLowerCase()) ?? { topic, mastery: null, notes: [], cards: [] };
    topics.set(topic.toLowerCase(), found);
    return found;
  };
  for (const row of mastery.data ?? []) {
    entry(row.topic).mastery = { score: row.score, trend: row.trend, correct: row.correct_count, incorrect: row.incorrect_count };
  }
  for (const row of notes.data ?? []) {
    entry(row.topic).notes.push({
      id: row.id,
      type: row.type,
      content: row.content,
      example: row.example,
      occurrences: row.occurrences,
      resolved: row.resolved,
      edited: row.edited_at !== null,
    });
  }
  for (const row of cards.data ?? []) entry(row.topic).cards.push(toCard(row));
  const order = { summary: 0, mistake: 1, open_question: 2, takeaway: 3 };
  for (const topic of topics.values()) topic.notes.sort((a, b) => order[a.type] - order[b.type]);
  return [...topics.values()].sort((a, b) => (a.mastery?.score ?? 101) - (b.mastery?.score ?? 101) || a.topic.localeCompare(b.topic));
}

const toCard = (row: { id: string; subject_id: string | null; topic: string; question: string; answer: string; due_at: string }): CardView => ({
  id: row.id,
  subjectId: row.subject_id,
  topic: row.topic,
  question: row.question,
  answer: row.answer,
  dueAt: row.due_at,
});

const CARDS = "id, subject_id, topic, question, answer, due_at" as const;

export async function countDueCards(): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase.from("flashcards").select("id", { count: "exact", head: true }).lte("due_at", new Date().toISOString());
  if (error) throw error;
  return count ?? 0;
}

interface CardFilter {
  /** Only the cards of one session. */
  summaryId?: string;
  /** Also cards that aren't due yet. */
  all?: boolean;
}

/** The deck for a review, the longest waiting first. */
export async function listCards({ summaryId, all }: CardFilter = {}, limit = 30): Promise<CardView[]> {
  const supabase = await createClient();
  let query = supabase.from("flashcards").select(CARDS);
  if (summaryId) query = query.eq("summary_id", summaryId);
  else if (!all) query = query.lte("due_at", new Date().toISOString());
  const { data, error } = await query.order("due_at").limit(limit);
  if (error) throw error;
  return data.map(toCard);
}

/** When the next card comes up. Null without any cards. */
export async function nextCardDue(): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("flashcards").select("due_at").order("due_at").limit(1).maybeSingle();
  if (error) throw error;
  return data?.due_at ?? null;
}
