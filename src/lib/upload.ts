"use client";

import { FILE_TYPES, fileExtension, MAX_FILE_BYTES } from "./documents/types";
import { publicEnv } from "./public-env";
import { createClient } from "./supabase/browser";

export class UploadError extends Error {
  constructor(readonly code: "wrong_type" | "too_big" | "upload" | "unauthorized") {
    super(code);
    this.name = "UploadError";
  }
}

/**
 * Sends a file straight from the browser to the student's own folder in the
 * private bucket. Going around our server keeps large files away from the
 * request size limits of serverless hosts. The bucket enforces size and type.
 */
export async function uploadToStorage(
  file: File,
  { folder, onProgress, signal }: { folder: "documents" | "chat"; onProgress?: (percent: number) => void; signal?: AbortSignal },
): Promise<string> {
  const extension = fileExtension(file.name);
  if (!extension) throw new UploadError("wrong_type");
  if (file.size > MAX_FILE_BYTES) throw new UploadError("too_big");

  const { data } = await createClient().auth.getSession();
  const session = data.session;
  if (!session) throw new UploadError("unauthorized");
  const path = `${session.user.id}/${folder}/${crypto.randomUUID()}.${extension}`;

  await new Promise<void>((resolve, reject) => {
    // fetch() can't report upload progress, XMLHttpRequest can.
    const request = new XMLHttpRequest();
    request.open("POST", `${publicEnv.supabaseUrl}/storage/v1/object/uploads/${path}`);
    request.setRequestHeader("Authorization", `Bearer ${session.access_token}`);
    request.setRequestHeader("apikey", publicEnv.supabasePublishableKey);
    request.setRequestHeader("Content-Type", FILE_TYPES[extension]);
    request.setRequestHeader("x-upsert", "false");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else if (request.status === 413) reject(new UploadError("too_big"));
      else if (request.status === 401 || request.status === 403) reject(new UploadError("unauthorized"));
      else reject(new UploadError("upload"));
    };
    request.onerror = () => reject(new UploadError("upload"));
    request.onabort = () => reject(new UploadError("upload"));
    signal?.addEventListener("abort", () => request.abort(), { once: true });
    request.send(file);
  });
  return path;
}

/** Camera photos are all called image.jpg; a date is more helpful in a list. */
export function friendlyName(file: File, locale: string): string {
  if (!/^(image|photo|img)[_-]?\d*\.(jpe?g|png|heic|webp)$/i.test(file.name)) return file.name;
  const stamp = new Date().toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return `Foto ${stamp.replaceAll(":", ".")}.${file.name.split(".").pop()}`;
}
