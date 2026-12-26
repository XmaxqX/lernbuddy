import { json, respond } from "@/lib/api";
import { removeForgottenUploads } from "@/lib/documents/forgotten";
import { serverEnv } from "@/lib/env";
import { runJobs } from "@/lib/jobs/queue";
import { forgetOldWithdrawals } from "@/lib/legal/withdrawals";
import { noteForgottenSessions } from "@/lib/notes/sessions";
import { forgetOldHits } from "@/lib/rate-limit";
import { sameSecret } from "@/lib/secrets";
import { sweepCalls } from "@/lib/voice/session";

export const maxDuration = 300;

/**
 * Closes calls nobody came back to, asks for notes on forgotten sessions, picks
 * up retries and whatever a stopped server left behind, and deletes uploads that
 * were never used. Call it every minute or so.
 */
export async function GET(request: Request) {
  return respond(async () => {
    const given = request.headers.get("authorization")?.replace(/^Bearer /, "");
    if (!sameSecret(given, serverEnv().CRON_SECRET)) return json({ error: "unauthorized" }, { status: 401 });
    const calls = await sweepCalls();
    const sessions = await noteForgottenSessions();
    const files = await removeForgottenUploads();
    await Promise.all([forgetOldHits(), forgetOldWithdrawals()]);
    const deadline = Date.now() + 200_000;
    let jobs = 0;
    for (let ran = await runJobs(); ran > 0 && Date.now() < deadline; ran = await runJobs()) jobs += ran;
    return json({ calls, sessions, files, jobs });
  });
}
