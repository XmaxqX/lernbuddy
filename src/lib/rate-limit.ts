import "server-only";

import { createHmac } from "node:crypto";

import { ApiError } from "./api";
import { requireEnv } from "./env";
import { log } from "./log";
import { createAdminClient } from "./supabase/admin";

interface Limit {
  times: number;
  seconds: number;
  /** From one internet connection. Ten times as much if nothing is said here: a whole class shares the one at school. */
  perConnection?: number;
}

/** How often one student may do something within a sliding window. */
const LIMITS = {
  chat: { times: 15, seconds: 60 },
  photo: { times: 20, seconds: 600 },
  upload: { times: 5, seconds: 600 },
  reread: { times: 10, seconds: 600 },
  call: { times: 3, seconds: 600 },
  reconnect: { times: 20, seconds: 600 },
  tool: { times: 60, seconds: 60 },
  checkout: { times: 10, seconds: 600 },
  export: { times: 3, seconds: 600 },
  /** Open to everybody and sends e-mails, so it counts per e-mail address, and few are enough for one connection. */
  withdrawal: { times: 5, seconds: 3600, perConnection: 10 },
} satisfies Record<string, Limit>;

/** Stops with 429 when somebody is too fast. `who` is the id of the student, or something else to count by. */
export async function limitRate(action: keyof typeof LIMITS, who: string, request: { headers: Pick<Headers, "get"> }): Promise<void> {
  const { times, seconds, perConnection = times * 10 }: Limit = LIMITS[action];
  const address = clientAddress(request.headers);
  const keys = [`${action}:user:${who}`];
  const limits = [times];
  if (address) {
    keys.push(`${action}:address:${fingerprint(address)}`);
    limits.push(perConnection);
  }

  const { data: wait, error } = await createAdminClient().rpc("rate_limit_take", { p_keys: keys, p_limits: limits, p_window_seconds: seconds });
  // A broken counter shouldn't lock everybody out. The daily limits still hold.
  if (error) return log.error("rate_limit.failed", { action, error: new Error(error.message) });
  if (wait > 0) {
    log.warn("rate_limit.hit", { action, who, waitSeconds: wait });
    throw new ApiError("tooFast", 429, wait);
  }
}

/** Vercel sets x-real-ip itself, so visitors can't make one up. Behind another proxy, make sure that it does the same. */
export function clientAddress(headers: Pick<Headers, "get">): string | null {
  const address = headers.get("x-real-ip")?.trim() || headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (!address) return null;
  // An IPv6 connection has billions of addresses. The first half stands for the connection.
  return address.includes(":") && !address.includes(".") ? expandIpv6(address).slice(0, 4).join(":") : address;
}

function expandIpv6(address: string): string[] {
  const [start, end] = address.split("%")[0].split("::");
  const head = start ? start.split(":") : [];
  const tail = end ? end.split(":") : [];
  const middle = address.includes("::") ? Array.from({ length: Math.max(0, 8 - head.length - tail.length) }, () => "0") : [];
  return [...head, ...middle, ...tail].map((group) => group.replace(/^0+(?=.)/, "").toLowerCase());
}

/** IP and e-mail addresses are personal data. This is enough to count, and it is gone after an hour. */
export function fingerprint(address: string): string {
  return createHmac("sha256", requireEnv("SUPABASE_SECRET_KEY")).update(`address:${address.toLowerCase()}`).digest("base64url").slice(0, 22);
}

export async function forgetOldHits(): Promise<void> {
  const { error } = await createAdminClient()
    .from("rate_limit_hits")
    .delete()
    .lt("at", new Date(Date.now() - 3_600_000).toISOString());
  if (error) log.warn("rate_limit.cleanup_failed", { error: new Error(error.message) });
}
