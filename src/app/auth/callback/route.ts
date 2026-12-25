import { type NextRequest, NextResponse } from "next/server";

import { log } from "@/lib/log";
import { publicEnv } from "@/lib/public-env";
import { safeNextPath } from "@/lib/safe-path";
import { createClient } from "@/lib/supabase/server";

/** Google sign-in and the default Supabase e-mail link land here with a one-time code. */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, publicEnv.appUrl));
    log.warn("auth.callback_failed", { code: error.code });
  }

  const url = new URL("/login", publicEnv.appUrl);
  url.searchParams.set("error", searchParams.get("provider") === "google" ? "google" : "link");
  return NextResponse.redirect(url);
}
