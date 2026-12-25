import { type NextRequest, NextResponse } from "next/server";

import { log } from "@/lib/log";
import { publicEnv } from "@/lib/public-env";
import { safeNextPath } from "@/lib/safe-path";
import { createClient } from "@/lib/supabase/server";

/**
 * Target of the link in our own e-mail template (supabase/templates/login.html).
 * A token hash also works when the link opens in a different browser than the one
 * that asked for it, which is the normal case on phones.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const next = safeNextPath(searchParams.get("next"));

  if (tokenHash) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type: "email", token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(next, publicEnv.appUrl));
    log.warn("auth.confirm_failed", { code: error.code });
  }

  return NextResponse.redirect(new URL("/login?error=link", publicEnv.appUrl));
}
