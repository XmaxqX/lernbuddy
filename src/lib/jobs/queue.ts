import "server-only";

import { after } from "next/server";

import { log } from "../log";
import { createAdminClient } from "../supabase/admin";
import type { Database } from "../supabase/database.types";

export type Job = Database["public"]["Tables"]["jobs"]["Row"];
export type JobKind = "ingest_document" | "session_notes";

/** Throw this from a handler if trying again can't help. */
export class PermanentJobError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "PermanentJobError";
  }
}

export interface JobHandler {
  run(job: Job): Promise<void>;
  /** Called once when the last attempt failed. */
  gaveUp?(job: Job, error: unknown): Promise<void>;
}

const handlers: Record<JobKind, () => Promise<JobHandler>> = {
  ingest_document: async () => (await import("../documents/ingest")).ingestHandler,
  session_notes: async () => {
    throw new PermanentJobError("not available yet");
  },
};

/** Queues work once per `refId` and starts it right after the response was sent. */
export async function enqueueJob(kind: JobKind, userId: string, refId: string) {
  const { data: jobId, error } = await createAdminClient().rpc("jobs_enqueue", {
    p_kind: kind,
    p_user_id: userId,
    p_ref_id: refId,
  });
  if (error) throw new Error(error.message);
  after(() => runJobs({ jobId }));
}

/**
 * Runs one given job, or whatever is due. Several servers can do this at the
 * same time; Postgres hands every job to one of them.
 */
export async function runJobs({ jobId, limit = 3 }: { jobId?: number; limit?: number } = {}): Promise<number> {
  const { data: jobs, error } = await createAdminClient().rpc("jobs_claim", { p_job_id: jobId, p_limit: limit });
  if (error) {
    log.error("jobs.claim_failed", { error: new Error(error.message) });
    return 0;
  }
  await Promise.all(jobs.map(runJob));
  return jobs.length;
}

async function runJob(job: Job) {
  const started = Date.now();
  const fields = { jobId: job.id, kind: job.kind, refId: job.ref_id, attempt: job.attempts };
  let handler: JobHandler | undefined;
  let failure: unknown;
  try {
    handler = await handlers[job.kind as JobKind]();
    await handler.run(job);
  } catch (error) {
    failure = error ?? new Error("unknown");
  }

  const { data: status, error } = await createAdminClient().rpc("jobs_finish", {
    p_job_id: job.id,
    p_error: failure === undefined ? undefined : failure instanceof Error ? failure.message : String(failure),
    p_retry: !(failure instanceof PermanentJobError),
  });
  if (error) log.error("jobs.finish_failed", { ...fields, error: new Error(error.message) });

  if (failure === undefined) {
    log.info("jobs.done", { ...fields, ms: Date.now() - started });
    return;
  }
  log.warn(status === "failed" ? "jobs.gave_up" : "jobs.will_retry", { ...fields, error: failure });
  if (status === "failed") {
    await handler?.gaveUp?.(job, failure).catch((cause: unknown) => log.error("jobs.gave_up_failed", { ...fields, error: cause }));
  }
}
