"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { addCredits, CREDIT_PACKS } from "@/lib/credits";
import { serverEnv } from "@/lib/env";

const input = z.object({
  pack: z.number().refine((n): n is (typeof CREDIT_PACKS)[number] => (CREDIT_PACKS as readonly number[]).includes(n)),
  requestId: z.uuid(),
});

/**
 * Stand-in for a checkout. To add Stripe: create a Checkout Session here, and
 * call addCredits() from the `checkout.session.completed` webhook with the
 * session id as idempotency key.
 */
export async function buyCreditsStub(raw: { pack: number; requestId: string }): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const parsed = input.safeParse(raw);
  if (!parsed.success || !serverEnv().CREDITS_STUB_PURCHASES) return { ok: false };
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
