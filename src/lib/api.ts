import "server-only";

import { z } from "zod";

import { type CurrentUser, getCurrentUser } from "./auth";
import { log } from "./log";
import { createClient } from "./supabase/server";

/** Sent to the browser as {"error": code}. Codes have sentences in the messages. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    /** For 429: seconds until it is worth trying again. */
    readonly retryAfter?: number,
  ) {
    super(code);
    this.name = "ApiError";
  }
}

export function json(data: unknown, init?: ResponseInit) {
  return Response.json(data, { ...init, headers: { "Cache-Control": "no-store", ...init?.headers } });
}

/** Turns thrown errors into JSON answers, so handlers can just throw. */
export async function respond(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ApiError) {
      const { code, status, retryAfter } = error;
      return retryAfter === undefined
        ? json({ error: code }, { status })
        : json({ error: code, retryAfter }, { status, headers: { "Retry-After": String(retryAfter) } });
    }
    if (error instanceof z.ZodError) return json({ error: "invalid" }, { status: 400 });
    log.error("api.unhandled", { error });
    return json({ error: "unknown" }, { status: 500 });
  }
}

export async function requireApiUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new ApiError("unauthorized", 401);
  return user;
}

/** For everything that sends a student's words or files to an AI provider. */
export async function requireConsent(): Promise<CurrentUser & { checkedHuman: boolean }> {
  const user = await requireApiUser();
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("consent_at, human_checked_at").eq("id", user.id).maybeSingle();
  if (!data?.consent_at) throw new ApiError("consentMissing", 403);
  return { ...user, checkedHuman: data.human_checked_at !== null };
}

export async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.output<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError("invalid", 400);
  }
  return schema.parse(body);
}
