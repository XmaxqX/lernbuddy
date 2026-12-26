"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { stubPurchases } from "@/lib/billing/enabled";
import { CREDIT_PACKS } from "@/lib/credit-packs";
import { addCredits } from "@/lib/credits";

const input = z.object({
  pack: z.number().refine((n) => CREDIT_PACKS.some((pack) => pack.credits === n)),
  requestId: z.uuid(),
});

/** Stand-in for the checkout in development and in the demo. The real one is /api/stripe/checkout. */
export async function buyCreditsStub(raw: { pack: number; requestId: string }): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const parsed = input.safeParse(raw);
  if (!parsed.success || !stubPurchases()) return { ok: false };
  await addCredits({
    userId: user.id,
    amount: parsed.data.pack,
    reason: "purchase",
    idempotencyKey: `stub:${user.id}:${parsed.data.requestId}`,
    note: "Test purchase",
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
