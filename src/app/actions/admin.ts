"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { isAdmin, requireUser } from "@/lib/auth";
import { addCredits } from "@/lib/credits";

const input = z.object({
  studentId: z.uuid(),
  amount: z.number().int().min(-100).max(100).refine((n) => n !== 0),
  note: z.string().trim().max(300),
  requestId: z.uuid(),
});

export type GrantResult = { ok: true; balance: number } | { ok: false; error: "errorAmount" | "errorBelowZero" };

export async function grantCredits(raw: z.input<typeof input>): Promise<GrantResult> {
  const user = await requireUser();
  if (!(await isAdmin(user))) throw new Error("forbidden");
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "errorAmount" };
  try {
    const balance = await addCredits({
      userId: parsed.data.studentId,
      amount: parsed.data.amount,
      reason: "grant",
      idempotencyKey: `grant:${parsed.data.requestId}`,
      note: parsed.data.note || null,
      createdBy: user.id,
    });
    revalidatePath("/admin");
    return { ok: true, balance };
  } catch (error) {
    if (error instanceof Error && error.message.includes("balance_below_zero")) return { ok: false, error: "errorBelowZero" };
    throw error;
  }
}
