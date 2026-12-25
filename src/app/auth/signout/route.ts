import { NextResponse } from "next/server";

import { publicEnv } from "@/lib/public-env";
import { createClient } from "@/lib/supabase/server";

export async function POST() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL("/", publicEnv.appUrl), { status: 303 });
}
