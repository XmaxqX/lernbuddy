import type { NextRequest } from "next/server";

import { contentSecurityPolicy } from "@/lib/security-headers";
import { updateSession } from "@/lib/supabase/session";

export async function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const policy = contentSecurityPolicy(nonce, {
    voiceProvider: process.env.VOICE_PROVIDER || "gemini-live",
    development: process.env.NODE_ENV === "development",
  });
  // Next.js reads the nonce from here and puts it on its own scripts.
  request.headers.set("Content-Security-Policy", policy);
  const response = await updateSession(request);
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  matcher: [
    // Static files, and machine-to-machine routes that bring their own secret.
    "/((?!_next/static|_next/image|icons/|voice/|sw\\.js|favicon\\.ico|icon|apple-icon|api/cron|api/stripe/webhook|api/voice/webhook|api/voice/tools).*)",
  ],
};
