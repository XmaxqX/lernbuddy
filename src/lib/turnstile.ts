import "server-only";

import { z } from "zod";

import { serverEnv } from "./env";
import { log } from "./log";
import { publicEnv } from "./public-env";
import { createClient } from "./supabase/server";

export const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Cloudflare Turnstile tells people from bots. Off as long as the keys aren't set. */
export const turnstileEnabled = () => publicEnv.turnstileSiteKey !== "" && serverEnv().TURNSTILE_SECRET_KEY !== undefined;

/** True for the signed-in student until the first message went through. */
export async function needsHumanCheck(): Promise<boolean> {
  if (!turnstileEnabled()) return false;
  const { data } = await (await createClient()).from("profiles").select("human_checked_at").maybeSingle();
  return data?.human_checked_at === null;
}

/** A token works once and for five minutes. */
export async function isHuman(token: string, address: string | null): Promise<boolean> {
  try {
    const response = await fetch(VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: serverEnv().TURNSTILE_SECRET_KEY, response: token, ...(address ? { remoteip: address } : {}) }),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    const answer = z.object({ success: z.boolean(), "error-codes": z.array(z.string()).default([]) }).parse(await response.json());
    if (!answer.success) log.warn("turnstile.refused", { codes: answer["error-codes"] });
    return answer.success;
  } catch (error) {
    // When Cloudflare is down, students can still ask. The limits per student and address hold.
    log.error("turnstile.unavailable", { error });
    return true;
  }
}
