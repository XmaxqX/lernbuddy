import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/session";

export function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Static files, and machine-to-machine routes that bring their own secret.
    "/((?!_next/static|_next/image|icons/|sw\\.js|favicon\\.ico|icon|apple-icon|api/cron|api/voice/webhook|api/voice/tools).*)",
  ],
};
