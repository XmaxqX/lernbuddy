import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { serverEnv } from "./env";
import { createClient } from "./supabase/server";

export interface CurrentUser {
  id: string;
  email: string | null;
}

/** Verified against the token signature. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : null };
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Admins are named in ADMIN_EMAILS, not in a table a student could write to. */
export function isAdmin(user: CurrentUser | null): boolean {
  if (!user?.email) return false;
  const admins = (serverEnv().ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(user.email.toLowerCase());
}
