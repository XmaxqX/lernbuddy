"use client";

import { createBrowserClient } from "@supabase/ssr";

import { publicEnv } from "../public-env";
import type { Database } from "./database.types";

export function createClient() {
  return createBrowserClient<Database>(publicEnv.supabaseUrl, publicEnv.supabasePublishableKey);
}
