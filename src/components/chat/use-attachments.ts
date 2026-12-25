"use client";

import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import type { ChatAttachment } from "@/lib/chat/types";
import { uploadToStorage } from "@/lib/upload";

const MAX_PHOTOS = 4;

/** Photos waiting next to the text field. */
export function usePhotos() {
  const t = useTranslations("chat");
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
          const body = (await response.json().catch(() => ({}))) as { attachment?: ChatAttachment };
          const { attachment } = body;
          if (!attachment) {
            toast.error(t("photoFailed"));
            continue;
          }
          setPhotos((list) => [...list, attachment].slice(-MAX_PHOTOS));
        } catch {
          toast.error(t("uploadFailed"));
        } finally {
          setUploading((count) => count - 1);
        }
      }
    },
    [t],
  );

  const remove = useCallback((path: string) => setPhotos((list) => list.filter((photo) => photo.path !== path)), []);
  const clear = useCallback(() => setPhotos([]), []);
  return { photos, uploading: uploading > 0, add, remove, clear };
}
