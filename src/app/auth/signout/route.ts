import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth";
import { publicEnv } from "@/lib/public-env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL("/", publicEnv.appUrl), { status: 303 });
}

export async function POST() {
  return signOut();
}

/**
 * Only for a session whose account no longer exists. A link on another site
 * must not be able to sign a real student out.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (user) {
    const { data } = await createAdminClient().from("profiles").select("id").eq("id", user.id).maybeSingle();
    if (data) return NextResponse.redirect(new URL("/home", publicEnv.appUrl), { status: 303 });
  }
  return signOut();
}
