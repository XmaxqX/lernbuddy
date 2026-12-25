"use client";

import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { useProblemText } from "@/components/library/use-problem-text";
import type { ChatAttachment } from "@/lib/chat/types";
import { createClient } from "@/lib/supabase/browser";
import { UploadError, uploadToStorage } from "@/lib/upload";

const MAX_PHOTOS = 4;

/** Photos waiting next to the text field. */
export function usePhotos() {
  const t = useTranslations("chat");
  const problem = useProblemText();
  const [photos, setPhotos] = useState<ChatAttachment[]>([]);
  const [uploading, setUploading] = useState(0);

  const add = useCallback(
    async (files: File[]) => {
      for (const file of files.slice(0, MAX_PHOTOS)) {
        setUploading((count) => count + 1);
        try {
          const path = await uploadToStorage(file, { folder: "chat" });
          const response = await fetch("/api/chat/attachments", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ path, name: file.name.slice(0, 200) }),
          });
          const { attachment, error } = (await response.json().catch(() => ({}))) as { attachment?: ChatAttachment; error?: string };
          if (!attachment) {
            toast.error(error === "wrong_type" ? problem(error, "upload") : t("photoFailed"));
            continue;
          }
          setPhotos((list) => [...list, attachment].slice(-MAX_PHOTOS));
        } catch (error) {
          toast.error(problem(error instanceof UploadError ? error.code : null, "upload"));
        } finally {
          setUploading((count) => count - 1);
        }
      }
    },
    [problem, t],
  );

  const remove = useCallback((path: string) => {
    setPhotos((list) => list.filter((photo) => photo.path !== path));
    // If this fails, the cron job finds the file a day later.
    void createClient().storage.from("uploads").remove([path]);
  }, []);
  const clear = useCallback(() => setPhotos([]), []);
  return { photos, uploading: uploading > 0, add, remove, clear };
}
