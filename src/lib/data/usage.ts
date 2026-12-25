import "server-only";

import { createAdminClient } from "../supabase/admin";

/** Across all students, so only for admins. */
export async function usageOfLastDays(days: number) {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data, error } = await createAdminClient().rpc("usage_report", { p_since: since });
  if (error) throw new Error(error.message);
  return data;
}
