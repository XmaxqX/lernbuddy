"use client";

import { useLocale } from "next-intl";
import { useCallback, useState } from "react";

import { fileExtension } from "@/lib/documents/types";
import { friendlyName, uploadToStorage, UploadError } from "@/lib/upload";

export interface PendingUpload {
  id: string;
  name: string;
  percent: number;
  /** Error code, see library.error_* */
  error: string | null;
}

/** Uploads files one after the other and registers them as documents. */
export function useUploads(onRegistered: (documentId: string) => void) {
  const locale = useLocale();
  const [uploads, setUploads] = useState<PendingUpload[]>([]);

  const patch = useCallback((id: string, values: Partial<PendingUpload>) => {
    setUploads((list) => list.map((upload) => (upload.id === id ? { ...upload, ...values } : upload)));
  }, []);

  const dismiss = useCallback((id: string) => setUploads((list) => list.filter((upload) => upload.id !== id)), []);

  const upload = useCallback(
    async (files: Iterable<File>, subjectId: string | null = null) => {
      const queue = [...files].map((file) => ({ id: crypto.randomUUID(), file, name: friendlyName(file, locale) }));
      setUploads((list) => [...queue.map(({ id, name }) => ({ id, name, percent: 0, error: null })), ...list]);
      for (const [index, { id, file, name }] of queue.entries()) {
        try {
          const [path, text] = await Promise.all([
            uploadToStorage(file, { folder: "documents", onProgress: (percent) => patch(id, { percent }) }),
            fileExtension(file.name) === "pdf" ? import("@/lib/documents/client-pdf").then(({ readTextLayer }) => readTextLayer(file)) : null,
          ]);
          const response = await fetch("/api/documents", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ path, name, subjectId, text }),
          });
          const body = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
          if (!response.ok || !body.id) {
            const error = body.error ?? "upload";
            // Too many for now: then the others don't have to be sent at all.
            const refused = error === "tooFast" || error === "limit" ? queue.slice(index) : [queue[index]];
            for (const item of refused) patch(item.id, { error });
            if (refused.length > 1) return;
            continue;
          }
          dismiss(id);
          onRegistered(body.id);
        } catch (error) {
          patch(id, { error: error instanceof UploadError ? error.code : "upload" });
        }
      }
    },
    [dismiss, locale, onRegistered, patch],
  );

  return { uploads, upload, dismiss };
}
