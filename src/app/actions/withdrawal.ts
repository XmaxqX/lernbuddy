"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { z } from "zod";

import { ApiError } from "@/lib/api";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { markHandled, takeWithdrawal, withdrawalInput } from "@/lib/legal/withdrawals";
import { log } from "@/lib/log";
import { fingerprint, limitRate } from "@/lib/rate-limit";

/** As typed, to fill the form again after a mistake. */
interface Typed {
  name: string;
  orderNumber: string;
  credits: string;
  email: string;
}
export type WithdrawResult =
  | { ok: true; receivedAt: string; mailed: boolean; name: string; email: string; orderNumber: string; credits: number | null }
  | { ok: false; error: "Invalid" | "TooFast" | "Failed"; typed: Typed };

/** Works without an account, because whoever deleted it can still withdraw, and without scripts. */
export async function withdraw(_: WithdrawResult | null, fields: FormData): Promise<WithdrawResult> {
  const read = (name: keyof Typed) => String(fields.get(name) ?? "").slice(0, 500);
  const typed = { name: read("name"), orderNumber: read("orderNumber"), credits: read("credits"), email: read("email") };
  const input = withdrawalInput.safeParse({ ...typed, credits: typed.credits.trim() === "" ? null : Number(typed.credits) });
  if (!input.success) return { ok: false, error: "Invalid", typed };
  try {
    await limitRate("withdrawal", fingerprint(input.data.email), { headers: await headers() });
    return { ok: true, ...input.data, ...(await takeWithdrawal(input.data, await getLocale())) };
  } catch (error) {
    if (error instanceof ApiError && error.code === "tooFast") return { ok: false, error: "TooFast", typed };
    log.error("withdrawal.failed", { error });
    return { ok: false, error: "Failed", typed };
  }
}

export async function finishWithdrawal(rawId: string): Promise<{ ok: boolean }> {
  const id = z.uuid().safeParse(rawId);
  if (!id.success || !(await isAdmin(await getCurrentUser()))) return { ok: false };
  await markHandled(id.data);
  revalidatePath("/admin");
  return { ok: true };
}
