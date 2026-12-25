import "server-only";

import { log } from "../log";
import { createAdminClient } from "../supabase/admin";

const AFTER_MS = 24 * 3_600_000;

/** Deletes uploads that were never sent or registered, a day later. */
export async function removeForgottenUploads(): Promise<number> {
  const admin = createAdminClient();
  const { data: paths, error } = await admin.rpc("forgotten_uploads", { p_before: new Date(Date.now() - AFTER_MS).toISOString() });
  const problem = error ?? (paths.length > 0 ? (await admin.storage.from("uploads").remove(paths)).error : null);
  if (problem) {
    log.error("documents.cleanup_failed", { error: new Error(problem.message) });
    return 0;
  }
  if (paths && paths.length > 0) log.info("documents.cleaned_up", { files: paths.length });
  return paths?.length ?? 0;
}
