"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import type { ChatAttachment } from "@/lib/chat/types";
import { log } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import { LEARNING_MODES } from "@/lib/tutor/modes";

const settings = z.object({
  mode: z.enum(LEARNING_MODES),
  subjectId: z.uuid().nullable(),
  documentIds: z.array(z.uuid()).max(20),
  topic: z.string().trim().max(200).nullable(),
});

export type ThreadSettings = z.input<typeof settings>;

export async function createThread(raw: ThreadSettings): Promise<{ id: string } | null> {
  const user = await requireUser();
  const parsed = settings.safeParse(raw);
  if (!parsed.success) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("chat_threads")
    .insert({
      user_id: user.id,
      mode: parsed.data.mode,
      subject_id: parsed.data.subjectId,
      document_ids: parsed.data.documentIds,
      topic: parsed.data.topic,
    })
    .select("id")
    .single();
  if (error) {
    log.error("chat.create_failed", { userId: user.id, error: new Error(error.message) });
    return null;
  }
  return data;
}

export async function updateThread(rawId: string, raw: Partial<ThreadSettings>): Promise<{ ok: boolean }> {
  await requireUser();
  const id = z.uuid().safeParse(rawId);
  const parsed = settings.partial().safeParse(raw);
  if (!id.success || !parsed.success) return { ok: false };
  const { mode, subjectId, documentIds, topic } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase
    .from("chat_threads")
    .update({
      ...(mode === undefined ? {} : { mode }),
      ...(subjectId === undefined ? {} : { subject_id: subjectId }),
      ...(documentIds === undefined ? {} : { document_ids: documentIds }),
      ...(topic === undefined ? {} : { topic }),
    })
    .eq("id", id.data);
  return { ok: !error };
}

/** Removes the chat with its photos. Notes made from it stay. */
export async function deleteThread(rawId: string): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const id = z.uuid().safeParse(rawId);
  if (!id.success) return { ok: false };
  const supabase = await createClient();
  const { data: messages } = await supabase.from("chat_messages").select("attachments").eq("thread_id", id.data);
  const paths = (messages ?? []).flatMap((message) =>
    ((message.attachments ?? []) as unknown as ChatAttachment[]).map((attachment) => attachment.path),
  );
  if (paths.length > 0) {
    const { error } = await supabase.storage.from("uploads").remove(paths);
    if (error) return { ok: false };
  }
  const { error } = await supabase.from("chat_threads").delete().eq("id", id.data);
  if (error) return { ok: false };
  log.info("chat.deleted", { userId: user.id, threadId: id.data });
  revalidatePath("/chat");
  return { ok: true };
}
