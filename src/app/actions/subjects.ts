"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createSubject } from "@/lib/data/subjects";
import type { Subject } from "@/lib/subjects";

export async function addSubject(rawName: string): Promise<Subject | null> {
  const user = await requireUser();
  const name = z.string().trim().min(1).max(60).safeParse(rawName);
  if (!name.success) return null;
  const subject = await createSubject(user.id, name.data);
  revalidatePath("/", "layout");
  return subject;
}
