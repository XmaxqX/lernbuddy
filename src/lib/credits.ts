import "server-only";

import { cache } from "react";

import { log } from "./log";
import { createAdminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

export const CREDIT_PACKS = [1, 5, 10] as const;

/** The signed-in student's balance. Cached per request. */
export const getBalance = cache(async (userId: string): Promise<number> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("credit_balance", { p_user_id: userId });
  if (error) throw error;
  return data;
});

interface AddCredits {
  userId: string;
  amount: number;
  reason: "purchase" | "grant";
  /** The same key never books twice. For Stripe later: the checkout session id. */
  idempotencyKey: string;
  note?: string | null;
  createdBy?: string | null;
}

export async function addCredits({ userId, amount, reason, idempotencyKey, note, createdBy }: AddCredits): Promise<number> {
  const { data, error } = await createAdminClient().rpc("credits_add", {
    p_user_id: userId,
    p_amount: amount,
    p_reason: reason,
    p_idempotency_key: idempotencyKey,
    p_note: note ?? undefined,
    p_created_by: createdBy ?? undefined,
  });
  if (error) {
    log.error("credits.add_failed", { userId, amount, reason, error: new Error(error.message) });
    throw new Error(error.message);
  }
  log.info("credits.added", { userId, amount, reason, balance: data, createdBy });
  return data;
}
