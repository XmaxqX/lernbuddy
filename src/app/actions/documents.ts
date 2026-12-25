"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { log } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";

const details = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(200),
  subjectId: z.uuid().nullable(),
  topic: z.string().trim().max(120),
});

export async function updateDocument(raw: z.input<typeof details>): Promise<{ ok: boolean }> {
  await requireUser();
  const parsed = details.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase
    .from("documents")
    .update({ name: parsed.data.name, subject_id: parsed.data.subjectId, topic: parsed.data.topic || null })
    .eq("id", parsed.data.id);
  if (error) {
    log.warn("documents.update_failed", { documentId: parsed.data.id, error: new Error(error.message) });
    return { ok: false };
  }
  revalidatePath("/library");
  return { ok: true };
}

/** File first, row second: if the file can't be removed, the entry stays and can be deleted again. */
export async function deleteDocument(rawId: string): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const id = z.uuid().safeParse(rawId);
  if (!id.success) return { ok: false };
  const supabase = await createClient();
  const { data: document } = await supabase.from("documents").select("storage_path").eq("id", id.data).maybeSingle();
  if (!document) return { ok: true };

  const { error: fileError } = await supabase.storage.from("uploads").remove([document.storage_path]);
  if (fileError) {
    log.error("documents.file_delete_failed", { userId: user.id, documentId: id.data, error: fileError });
    return { ok: false };
  }
  const { error } = await supabase.from("documents").delete().eq("id", id.data); // chunks go with it
  if (error) {
    log.error("documents.delete_failed", { userId: user.id, documentId: id.data, error: new Error(error.message) });
    return { ok: false };
  }
  log.info("documents.deleted", { userId: user.id, documentId: id.data });
  revalidatePath("/library");
  return { ok: true };
}
