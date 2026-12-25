import "server-only";

import { createClient } from "@supabase/supabase-js";

import { requireEnv } from "../env";
import { publicEnv } from "../public-env";
import type { Database } from "./database.types";

function build() {
  return createClient<Database>(publicEnv.supabaseUrl, requireEnv("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

let client: ReturnType<typeof build> | undefined;

/**
 * Bypasses Row Level Security. Only for the credit ledger, voice metering,
 * background jobs and webhooks, and always with an explicit user id.
 */
export function createAdminClient() {
  client ??= build();
  return client;
}

export type AdminClient = ReturnType<typeof createAdminClient>;
