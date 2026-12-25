"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { deleteAccount } from "@/lib/account/delete";
import { requireUser } from "@/lib/auth";
import { log } from "@/lib/log";
import { refreshKnowledgeSummaryQuietly } from "@/lib/notes/refresh";
import { COVER_COLORS } from "@/lib/subjects";
import { createClient } from "@/lib/supabase/server";
import { LEARNING_MODES } from "@/lib/tutor/modes";

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);

const profileInput = z
  .object({
    name: text(80),
    level: text(80),
    goal: text(500),
    mode: z.enum(LEARNING_MODES),
    tutorLanguage: z.enum(["de", "en"]),
  })
  .partial();

export async function updateProfile(raw: z.input<typeof profileInput>): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const parsed = profileInput.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const { name, level, goal, mode, tutorLanguage } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      ...(name === undefined ? {} : { display_name: name }),
      ...(level === undefined ? {} : { school_level: level }),
      ...(goal === undefined ? {} : { learning_goal: goal }),
      ...(mode === undefined ? {} : { preferred_mode: mode }),
      ...(tutorLanguage === undefined ? {} : { tutor_language: tutorLanguage }),
    })
    .eq("id", user.id);
  if (error) log.error("account.update_failed", { userId: user.id, error: new Error(error.message) });
  revalidatePath("/", "layout");
  return { ok: !error };
}

const subjectInput = z.object({ id: z.uuid(), name: z.string().trim().min(1).max(60), color: z.enum(COVER_COLORS) });

export async function updateSubject(raw: z.input<typeof subjectInput>): Promise<{ ok: boolean; taken?: boolean }> {
  const user = await requireUser();
  const parsed = subjectInput.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const { id, name, color } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from("subjects").update({ name, color }).eq("id", id);
  if (error) return { ok: false, taken: error.code === "23505" };
  // The tutor's short profile mentions subjects by name.
  await refreshKnowledgeSummaryQuietly(user.id);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteSubject(rawId: string): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const id = z.uuid().safeParse(rawId);
  if (!id.success) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.from("subjects").delete().eq("id", id.data);
  if (error) return { ok: false };
  await refreshKnowledgeSummaryQuietly(user.id);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** The confirmation word was typed in the dialog. This only runs for the signed-in account itself. */
export async function deleteMyAccount(): Promise<{ ok: boolean }> {
  const user = await requireUser();
  try {
    await deleteAccount(user.id);
  } catch (error) {
    log.error("account.delete_failed", { userId: user.id, error });
    return { ok: false };
  }
  const supabase = await createClient();
  // The session is worthless now; this removes its cookies.
  await supabase.auth.signOut({ scope: "local" });
  return { ok: true };
}
