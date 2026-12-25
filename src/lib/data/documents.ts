import "server-only";

import { createClient } from "../supabase/server";

const COLUMNS = "id, name, status, error_code, mime_type, size_bytes, page_count, topic, summary, subject_id, created_at" as const;

export interface LibraryDocument {
  id: string;
  name: string;
  status: "uploaded" | "processing" | "ready" | "failed";
  problem: string | null;
  mime: string;
  pageCount: number | null;
  topic: string | null;
  summary: string | null;
  subjectId: string | null;
  createdAt: string;
}

export async function listDocuments(): Promise<LibraryDocument[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("documents").select(COLUMNS).order("created_at", { ascending: false }).limit(300);
  if (error) throw error;
  return data.map((row) => ({
    id: row.id,
    name: row.name,
    status: row.status,
    problem: row.error_code,
    mime: row.mime_type,
    pageCount: row.page_count,
    topic: row.topic,
    summary: row.summary,
    subjectId: row.subject_id,
    createdAt: row.created_at,
  }));
}
