import { after } from "next/server";
import { z } from "zod";

import { ApiError, json, readJson, requireApiUser, requireConsent, respond } from "@/lib/api";
import { listDocuments } from "@/lib/data/documents";
import { firstBytes } from "@/lib/documents/first-bytes";
import { matchesType } from "@/lib/documents/sniff";
import { FILE_TYPES, fileExtension, MAX_FILE_BYTES, MAX_PAGES } from "@/lib/documents/types";
import { serverEnv } from "@/lib/env";
import { enqueueJob, runJobs } from "@/lib/jobs/queue";
import { log } from "@/lib/log";
import { limitRate } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 300;

const input = z.object({
  path: z.string().max(300),
  name: z.string().trim().min(1).max(200),
  subjectId: z.uuid().nullable().default(null),
  /** Text the browser found in a PDF, see lib/documents/client-pdf.ts. It only ever ends up in this student's own material. */
  text: z
    .object({
      pageCount: z.number().int().min(1).max(MAX_PAGES),
      pages: z.record(z.string().regex(/^[1-9]\d{0,2}$/), z.string().max(60_000)),
    })
    .nullable()
    .default(null),
});

/** The library polls this while something is being read. */
export async function GET() {
  return respond(async () => {
    await requireApiUser();
    after(() => runJobs()); // due retries don't have to wait for the cron job
    return json({ documents: await listDocuments() });
  });
}

/**
 * Registers a file the browser has already put into its own folder of the
 * private bucket, and starts reading it.
 */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireConsent();
    const body = await readJson(request, input);
    const extension = fileExtension(body.name);
    if (!extension) throw new ApiError("wrong_type", 415);
    if (!body.path.startsWith(`${user.id}/documents/`) || body.path.includes("..")) throw new ApiError("invalid", 400);

    const admin = createAdminClient();
    const refuse = async (code: string, status: number, retryAfter?: number): Promise<never> => {
      await admin.storage.from("uploads").remove([body.path]);
      throw new ApiError(code, status, retryAfter);
    };
    await limitRate("upload", user.id, request).catch(async (error: unknown) => {
      if (error instanceof ApiError) await refuse(error.code, error.status, error.retryAfter);
      throw error;
    });
    const limit = serverEnv().UPLOAD_DAILY_LIMIT;
    if (limit > 0) {
      const { count } = await admin
        .from("documents")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
      if ((count ?? 0) >= limit) await refuse("limit", 429);
    }
    const { data: file, error: infoError } = await admin.storage.from("uploads").info(body.path);
    if (infoError || !file) throw new ApiError("missing_file", 404);
    if ((file.size ?? 0) > MAX_FILE_BYTES) await refuse("too_big", 413);
    // A name says nothing. The background job looks at the whole file once more before it reads it.
    if (!matchesType(await firstBytes(body.path), FILE_TYPES[extension])) await refuse("wrong_type", 415);

    if (body.subjectId) {
      const supabase = await createClient();
      const { data: subject } = await supabase.from("subjects").select("id").eq("id", body.subjectId).maybeSingle();
      if (!subject) throw new ApiError("invalid", 400);
    }

    const { data: document, error } = await admin
      .from("documents")
      .insert({
        user_id: user.id,
        name: body.name,
        storage_path: body.path,
        mime_type: FILE_TYPES[extension],
        size_bytes: file.size ?? 0,
        subject_id: body.subjectId,
        ...(body.text && extension === "pdf" ? { page_count: body.text.pageCount, read_pages: body.text.pages } : {}),
      })
      .select("id")
      .single();
    if (error?.code === "23505") throw new ApiError("invalid", 409);
    if (error) throw new Error(error.message);

    await enqueueJob("ingest_document", user.id, document.id);
    log.info("documents.uploaded", { userId: user.id, documentId: document.id, mime: FILE_TYPES[extension], bytes: file.size });
    return json({ id: document.id }, { status: 201 });
  });
}
