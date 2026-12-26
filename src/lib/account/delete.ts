import "server-only";

import { deleteStripeCustomer } from "../billing/checkout";
import { log } from "../log";
import { createAdminClient } from "../supabase/admin";
import { voiceProvider } from "../voice/provider";
import { endCall, getOpenCall } from "../voice/session";

const FOLDERS = ["documents", "chat"];

/**
 * Right to erasure: a running call, files, the voice provider's copies of calls,
 * then the account. Deleting the account takes every row with it. What stays are usage
 * numbers without any link to a person.
 */
export async function deleteAccount(userId: string): Promise<void> {
  const admin = createAdminClient();

  const open = await getOpenCall(userId);
  if (open) await endCall(userId, open.id, "student_ended");

  // Files first. If that fails, the account is still there and the student can try again.
  for (const folder of FOLDERS) {
    for (;;) {
      const { data: files, error } = await admin.storage.from("uploads").list(`${userId}/${folder}`, { limit: 100 });
      if (error) throw new Error(error.message);
      if (files.length === 0) break;
      const { error: removeError } = await admin.storage.from("uploads").remove(files.map((file) => `${userId}/${folder}/${file.name}`));
      if (removeError) throw new Error(removeError.message);
    }
  }

  await deleteCalls(userId);
  await deleteStripeCustomer(userId);

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) throw new Error(error.message);
  log.info("account.deleted", { userId });
}

/** The provider deletes calls by itself after 30 days, so an error here doesn't stop the deletion. */
async function deleteCalls(userId: string): Promise<void> {
  const { data: sessions, error } = await createAdminClient()
    .from("voice_sessions")
    .select("provider, provider_conversation_ids")
    .eq("user_id", userId)
    .neq("provider", "mock")
    .limit(1000);
  if (error) throw new Error(error.message);
  for (const session of sessions) {
    const results = await Promise.allSettled(
      session.provider_conversation_ids.map(async (id) => voiceProvider(session.provider).deleteCall(id)),
    );
    results.forEach((result, index) => {
      if (result.status === "rejected") {
        log.error("account.call_not_deleted", { conversationId: session.provider_conversation_ids[index], error: result.reason });
      }
    });
  }
}
