import "server-only";

import type { Json } from "../supabase/database.types";
import { createClient } from "../supabase/server";
import type { Citation } from "../tutor/citations";
import type { LearningMode } from "../tutor/modes";
import type { ChatAttachment, ChatMessage, QuizScore } from "./types";

export interface ThreadSummary {
  id: string;
  title: string;
  mode: LearningMode;
  subjectId: string | null;
  lastMessageAt: string;
}

export interface Thread extends ThreadSummary {
  documentIds: string[];
  topic: string | null;
}

const ATTACHMENT_LINK_SECONDS = 60 * 60;

export async function listThreads(limit = 30): Promise<ThreadSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("chat_threads")
    .select("id, title, mode, subject_id, last_message_at")
    .neq("title", "")
    .order("last_message_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data.map((row) => ({
    id: row.id,
    title: row.title,
    mode: row.mode,
    subjectId: row.subject_id,
    lastMessageAt: row.last_message_at,
  }));
}

export async function getThread(id: string): Promise<Thread | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("chat_threads").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id,
    title: data.title,
    mode: data.mode,
    subjectId: data.subject_id,
    documentIds: data.document_ids,
    topic: data.topic,
    lastMessageAt: data.last_message_at,
  };
}

type MessageRow = {
  id: string;
  role: string;
  content: string;
  mode: LearningMode;
  attachments: Json;
  citations: Json;
  created_at: string;
};

export function toChatMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    role: row.role === "tutor" ? "tutor" : "student",
    content: row.content,
    mode: row.mode,
    // Both columns are only written by our own server code.
    attachments: (row.attachments ?? []) as unknown as ChatAttachment[],
    citations: (row.citations ?? []) as unknown as Citation[],
    createdAt: row.created_at,
  };
}

/** Messages in order, with links for the photos. */
export async function getMessages(threadId: string): Promise<ChatMessage[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("chat_messages")
    .select("id, role, content, mode, attachments, citations, created_at")
    .eq("thread_id", threadId)
    .order("created_at")
    .limit(500);
  if (error) throw error;
  const messages = data.map(toChatMessage);

  const paths = messages.flatMap((message) => message.attachments.map((attachment) => attachment.path));
  if (paths.length > 0) {
    const { data: links } = await supabase.storage.from("uploads").createSignedUrls(paths, ATTACHMENT_LINK_SECONDS);
    const urls = new Map((links ?? []).map((link) => [link.path, link.signedUrl]));
    for (const message of messages) {
      message.attachments = message.attachments.map((attachment) => ({ ...attachment, url: urls.get(attachment.path) ?? undefined }));
    }
  }
  return messages;
}

export async function getScore(threadId: string): Promise<QuizScore> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("quiz_answers").select("correct").eq("thread_id", threadId);
  if (error) throw error;
  return { correct: data.filter((row) => row.correct).length, total: data.length };
}
