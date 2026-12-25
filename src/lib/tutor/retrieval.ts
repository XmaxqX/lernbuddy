import "server-only";

import { embedTexts } from "../ai/embeddings";
import { recordUsage } from "../ai/usage";
import { log } from "../log";
import { createAdminClient } from "../supabase/admin";
import type { Excerpt } from "./citations";

interface SearchInput {
  userId: string;
  query: string;
  documentIds?: string[];
  subjectId?: string | null;
  limit?: number;
  refId?: string;
}

/**
 * Finds the passages of a student's material that fit a question. Runs on the
 * server with the verified user id, for chat and for the voice agent's tool.
 */
export async function searchMaterials({ userId, query, documentIds = [], subjectId, limit = 6, refId }: SearchInput): Promise<Excerpt[]> {
  const text = query.replace(/\s+/g, " ").trim().slice(0, 2000);
  if (!text) return [];
  const admin = createAdminClient();

  let ready = admin.from("documents").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "ready");
  if (documentIds.length > 0) ready = ready.in("id", documentIds);
  else if (subjectId) ready = ready.eq("subject_id", subjectId);
  const { count, error: countError } = await ready;
  if (countError) throw new Error(countError.message);
  if (!count) return [];

  // Without the embedding service the keyword half of the search still works.
  let embedding: string | undefined;
  try {
    const embedded = await embedTexts([{ text }], "query");
    embedding = JSON.stringify(embedded.vectors[0]);
    await recordUsage({
      userId,
      kind: "embedding",
      provider: embedded.provider,
      model: embedded.model,
      refId,
      inputTokens: embedded.tokens,
    });
  } catch (error) {
    log.warn("retrieval.embedding_failed", { userId, error });
  }

  const { data, error } = await admin.rpc("search_document_chunks", {
    p_user_id: userId,
    p_query: text,
    p_embedding: embedding,
    p_document_ids: documentIds.length > 0 ? documentIds : undefined,
    p_subject_id: documentIds.length === 0 && subjectId ? subjectId : undefined,
    p_limit: limit,
  });
  if (error) throw new Error(error.message);
  return data.map((row, index) => ({
    n: index + 1,
    documentId: row.document_id,
    documentName: row.document_name,
    pageStart: row.page_start,
    pageEnd: row.page_end,
    heading: row.heading,
    content: row.content,
  }));
}
