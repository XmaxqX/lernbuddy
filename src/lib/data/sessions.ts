import "server-only";

import type { TopicProgress } from "../notes/plan-notes";
import { createClient } from "../supabase/server";

export interface SessionListItem {
  id: string;
  kind: "chat" | "voice";
  status: "pending" | "ready" | "empty" | "failed";
  title: string | null;
  topics: string[];
  createdAt: string;
}

export interface SessionSummary extends SessionListItem {
  sourceId: string;
  summary: string | null;
  nextStep: string | null;
  progress: TopicProgress[];
}

export interface SessionNote {
  id: string;
  type: "summary" | "mistake" | "takeaway" | "open_question";
  topic: string;
  content: string;
  example: string | null;
}

export async function listSessions(limit = 5): Promise<SessionListItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("session_summaries")
    .select("id, kind, status, title, topics, created_at")
    .neq("status", "empty")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data.map((row) => ({
    id: row.id,
    kind: row.kind,
    status: row.status as SessionListItem["status"],
    title: row.title,
    topics: row.topics,
    createdAt: row.created_at,
  }));
}

export async function getSession(id: string): Promise<{ summary: SessionSummary; notes: SessionNote[]; cards: number } | null> {
  const supabase = await createClient();
  const [row, notes, cards] = await Promise.all([
    supabase.from("session_summaries").select("*").eq("id", id).maybeSingle(),
    supabase.from("study_notes").select("id, type, topic, content, example").eq("summary_id", id).order("created_at"),
    supabase.from("flashcards").select("id", { count: "exact", head: true }).eq("summary_id", id),
  ]);
  const error = row.error ?? notes.error ?? cards.error;
  if (error) throw error;
  if (!row.data) return null;
  return {
    summary: {
      id: row.data.id,
      kind: row.data.kind,
      status: row.data.status as SessionSummary["status"],
      title: row.data.title,
      topics: row.data.topics,
      createdAt: row.data.created_at,
      sourceId: row.data.source_id,
      summary: row.data.summary,
      nextStep: row.data.next_step,
      // Only written by our own notes job.
      progress: (row.data.progress ?? []) as unknown as TopicProgress[],
    },
    notes: notes.data ?? [],
    cards: cards.count ?? 0,
  };
}

/** The summary page of a call, if it has one. */
export async function findSummaryOf(sourceId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("session_summaries")
    .select("id")
    .eq("source_id", sourceId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}
