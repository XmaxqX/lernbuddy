"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";

import { ApiError } from "@/lib/api";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { markHandled, takeWithdrawal, withdrawalInput } from "@/lib/legal/withdrawals";
import { log } from "@/lib/log";
import { fingerprint, limitRate } from "@/lib/rate-limit";

export type WithdrawResult =
  | { ok: true; receivedAt: string; mailed: boolean; name: string; email: string; orderNumber: string; credits: number | null }
  | { ok: false; error: "Invalid" | "TooFast" | "Failed" };

/** Works without an account: whoever deleted it can still withdraw. */
export async function withdraw(raw: z.input<typeof withdrawalInput>): Promise<WithdrawResult> {
  const input = withdrawalInput.safeParse(raw);
  if (!input.success) return { ok: false, error: "Invalid" };
  try {
    await limitRate("withdrawal", fingerprint(input.data.email), { headers: await headers() });
    return { ok: true, ...input.data, ...(await takeWithdrawal(input.data, await getLocale())) };
  } catch (error) {
    if (error instanceof ApiError && error.code === "tooFast") return { ok: false, error: "TooFast" };
    log.error("withdrawal.failed", { error });
    return { ok: false, error: "Failed" };
  }
}

export async function finishWithdrawal(rawId: string): Promise<{ ok: boolean }> {
  const id = z.uuid().safeParse(rawId);
  if (!id.success || !(await isAdmin(await getCurrentUser()))) return { ok: false };
  await markHandled(id.data);
  revalidatePath("/admin");
  return { ok: true };
}
