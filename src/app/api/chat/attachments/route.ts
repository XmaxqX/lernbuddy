import { z } from "zod";

import { ApiError, json, readJson, requireApiUser, respond } from "@/lib/api";
import { normalizeImage } from "@/lib/documents/image";
import { sniffKind } from "@/lib/documents/sniff";
import { DocumentError } from "@/lib/documents/types";
import { limitRate } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const input = z.object({ path: z.string().max(300), name: z.string().trim().min(1).max(200) });

/** Swaps an uploaded photo for an upright JPEG that browsers and models can read. */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireApiUser();
    const { path, name } = await readJson(request, input);
    if (!path.startsWith(`${user.id}/chat/`) || path.includes("..")) throw new ApiError("invalid", 400);
    await limitRate("photo", user.id, request);

    const bucket = (await createClient()).storage.from("uploads");
    const { data: original, error } = await bucket.download(path);
    if (error) throw new ApiError("missing_file", 404);
    const bytes = new Uint8Array(await original.arrayBuffer());
    try {
      if (!["jpeg", "png", "webp", "heic"].includes(sniffKind(bytes))) throw new ApiError("wrong_type", 415);
      const jpeg = await normalizeImage(bytes);
      const target = `${user.id}/chat/${crypto.randomUUID()}.jpg`;
      const { error: uploadError } = await bucket.upload(target, jpeg, { contentType: "image/jpeg" });
      if (uploadError) throw uploadError;
      const { data: link } = await bucket.createSignedUrl(target, 3600);
      return json({ attachment: { path: target, name, url: link?.signedUrl } }, { status: 201 });
    } catch (cause) {
      if (cause instanceof DocumentError) throw new ApiError("corrupt", 422);
      throw cause;
    } finally {
      await bucket.remove([path]);
    }
  });
}
