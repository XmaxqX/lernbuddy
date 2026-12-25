import "server-only";

import { cache } from "react";

import { type CoverColor, pickCover, type Subject } from "../subjects";
import { createClient } from "../supabase/server";

export const listSubjects = cache(async (): Promise<Subject[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("subjects").select("id, name, color").order("name");
  if (error) throw error;
  return data.map((row) => ({ ...row, color: row.color as CoverColor }));
});

/** Returns the existing subject if there already is one with this name. */
export async function createSubject(userId: string, rawName: string): Promise<Subject> {
  const name = rawName.trim().replace(/\s+/g, " ").slice(0, 60);
  const subjects = await listSubjects();
  const existing = subjects.find((subject) => subject.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("subjects")
    .insert({ user_id: userId, name, color: pickCover(name, subjects.map((subject) => subject.color)) })
    .select("id, name, color")
    .single();
  if (error) throw error;
  return { ...data, color: data.color as CoverColor };
}
