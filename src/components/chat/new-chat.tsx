"use client";

import { BookOpen } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useState, useTransition } from "react";
import { toast } from "sonner";

import { createThread } from "@/app/actions/chat";
import { ModePicker } from "@/components/modes/mode-picker";
import { SubjectTag } from "@/components/subjects/subject-tag";
import { Button } from "@/components/ui/button";
import type { ChatAttachment } from "@/lib/chat/types";
import type { Subject } from "@/lib/subjects";
import type { LearningMode } from "@/lib/tutor/modes";

import { Composer } from "./composer";
import { type MaterialOption, MaterialSheet } from "./material-sheet";
import { handOver } from "./pending";
import { UploadStatus } from "./upload-status";
import { useMaterial } from "./use-material";

interface NewChatProps {
  initialMode: LearningMode;
  initialSubjectId: string | null;
  initialDocumentIds: string[];
  initialText: string;
  topic: string | null;
  subjects: Subject[];
  documents: MaterialOption[];
}

export function NewChat({ initialMode, initialSubjectId, initialDocumentIds, initialText, topic, subjects, documents }: NewChatProps) {
  const t = useTranslations("chat");
  const errors = useTranslations("errors");
  const router = useRouter();
  const [mode, setMode] = useState(initialMode);
  const [subjectId, setSubjectId] = useState(initialSubjectId);
  const [documentIds, setDocumentIds] = useState(initialDocumentIds);
  const [open, setOpen] = useState(false);
  const [starting, startTransition] = useTransition();
  const onAttached = useCallback((id: string) => setDocumentIds((ids) => [...ids, id]), []);
  const material = useMaterial(documents, subjectId, onAttached);
  const subject = subjects.find((item) => item.id === subjectId);

  function start(text: string, attachments: ChatAttachment[]) {
    startTransition(async () => {
      const thread = await createThread({ mode, subjectId, documentIds, topic }).catch(() => null);
      if (!thread) {
        toast.error(errors("unknown"));
        return;
      }
      handOver(thread.id, { text, attachments });
      router.push(`/chat/${thread.id}`);
    });
  }

  return (
    <div className="mt-5">
      <div className="mb-1.5 -ml-2 flex flex-wrap items-center gap-x-1">
        <ModePicker value={mode} onChange={setMode} />
        <Button type="button" variant="ghost" className="max-w-full min-w-0 px-2" onClick={() => setOpen(true)}>
          <BookOpen aria-hidden />
          <span className="flex min-w-0 items-center gap-2 truncate">
            {subject ? <SubjectTag subject={subject} /> : null}
            {documentIds.length > 0 ? t("usingMaterial", { count: documentIds.length }) : subject ? null : t("settings")}
          </span>
        </Button>
      </div>
      <Composer
        onSend={start}
        onDocuments={material.attach}
        busy={starting}
        initialText={initialText}
        status={<UploadStatus uploads={material.uploads} reading={material.reading} onDismiss={material.dismiss} />}
      />
      <MaterialSheet
        open={open}
        onOpenChange={setOpen}
        subjects={subjects}
        documents={material.documents}
        subjectId={subjectId}
        documentIds={documentIds}
        onSubject={setSubjectId}
        onDocuments={setDocumentIds}
      />
    </div>
  );
}
