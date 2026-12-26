import { z } from "zod";

import { ApiError, json, requireApiUser, respond } from "@/lib/api";
import { enqueueJob } from "@/lib/jobs/queue";
import { limitRate } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 300;

export async function POST(request: Request, { params }: RouteContext<"/api/documents/[id]/retry">) {
  return respond(async () => {
    const user = await requireApiUser();
    const id = z.uuid().parse((await params).id);
    await limitRate("reread", user.id, request);
    const { data, error } = await createAdminClient()
      .from("documents")
      .update({ status: "uploaded", error_code: null })
      .eq("id", id)
      .eq("user_id", user.id)
      .eq("status", "failed")
      .select("id");
    if (error) throw new Error(error.message);
    if (data.length === 0) throw new ApiError("notFound", 404);
    await enqueueJob("ingest_document", user.id, id);
    return json({ ok: true });
  });
}
