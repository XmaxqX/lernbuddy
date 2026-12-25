import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { serverEnv } from "./env";
import { log } from "./log";
import { publicEnv } from "./public-env";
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

/** What is switched on in Supabase. Public information, asked at most every five minutes. */
async function authSettings(): Promise<{ google: boolean; confirmsEmail: boolean }> {
  const response = await fetch(`${publicEnv.supabaseUrl}/auth/v1/settings`, {
    headers: { apikey: publicEnv.supabasePublishableKey },
    next: { revalidate: 300 },
  }).catch(() => null);
  if (!response?.ok) return { google: false, confirmsEmail: false };
  const settings = (await response.json()) as { external?: { google?: boolean }; mailer_autoconfirm?: boolean };
  return { google: settings.external?.google === true, confirmsEmail: settings.mailer_autoconfirm === false };
}

export async function googleSignInEnabled(): Promise<boolean> {
  return (await authSettings()).google;
}

/**
 * Admins are named in ADMIN_EMAILS, not in a table a student could write to.
 * That is only worth something if an address belongs to whoever signed up with it.
 */
export async function isAdmin(user: CurrentUser | null): Promise<boolean> {
  if (!user?.email) return false;
  const admins = (serverEnv().ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  if (!admins.includes(user.email.toLowerCase())) return false;
  if ((await authSettings()).confirmsEmail) return true;
  log.warn("auth.admin_refused", { userId: user.id, reason: 'Supabase is unreachable or "Confirm email" is off' });
  return false;
}
