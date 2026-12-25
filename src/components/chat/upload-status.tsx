"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";

import { useProblemText } from "@/components/library/use-problem-text";
import type { PendingUpload } from "@/components/library/use-uploads";
import { Button } from "@/components/ui/button";

interface UploadStatusProps {
  uploads: PendingUpload[];
  reading: { id: string; name: string }[];
  onDismiss: (id: string) => void;
}

export function UploadStatus({ uploads, reading, onDismiss }: UploadStatusProps) {
  const t = useTranslations("library");
  const chat = useTranslations("chat");
  const problem = useProblemText();
  if (uploads.length === 0 && reading.length === 0) return null;
  return (
    <ul role="status" className="flex flex-col gap-1 text-sm">
      {uploads.map((upload) => (
        <li key={upload.id} className="flex items-center justify-between gap-2">
          <span className={upload.error ? "text-redpen" : "text-muted-foreground"}>
            {upload.name}: {upload.error ? problem(upload.error, "upload") : t("uploading", { percent: String(upload.percent) })}
          </span>
          {upload.error ? (
            <Button variant="ghost" size="icon-sm" aria-label={t("dismiss")} onClick={() => onDismiss(upload.id)}>
              <X aria-hidden />
            </Button>
          ) : null}
        </li>
      ))}
      {reading
        .filter((document) => document.name)
        .map((document) => (
          <li key={document.id} className="text-muted-foreground">
            {chat("reading", { name: document.name })}
          </li>
        ))}
    </ul>
  );
}
