import { z } from "zod";

import { ApiError, requireApiUser, respond } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";

/** Opens the original file through a link that works for one minute. */
export async function GET(_request: Request, { params }: RouteContext<"/api/documents/[id]/file">) {
  return respond(async () => {
    await requireApiUser();
    const id = z.uuid().parse((await params).id);
    const supabase = await createClient();
    const { data: document } = await supabase.from("documents").select("storage_path, name").eq("id", id).maybeSingle();
    if (!document) throw new ApiError("notFound", 404);
    const { data, error } = await supabase.storage.from("uploads").createSignedUrl(document.storage_path, 60);
    if (error) throw new ApiError("missing_file", 404);
    return new Response(null, { status: 302, headers: { Location: data.signedUrl, "Cache-Control": "no-store" } });
  });
}
