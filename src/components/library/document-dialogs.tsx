"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { deleteDocument, updateDocument } from "@/app/actions/documents";
import { SubjectPicker } from "@/components/subjects/subject-picker";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { LibraryDocument } from "@/lib/data/documents";
import type { Subject } from "@/lib/subjects";

interface EditProps {
  document: LibraryDocument;
  subjects: Subject[];
  onClose: () => void;
  onSaved: (values: Pick<LibraryDocument, "name" | "subjectId" | "topic">) => void;
}

export function EditDocumentDialog({ document, subjects, onClose, onSaved }: EditProps) {
  const t = useTranslations("library");
  const common = useTranslations("common");
  const errors = useTranslations("errors");
  const id = useId();
  const [name, setName] = useState(document.name);
  const [topic, setTopic] = useState(document.topic ?? "");
  const [subjectId, setSubjectId] = useState(document.subjectId);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      const result = await updateDocument({ id: document.id, name, subjectId, topic }).catch(() => ({ ok: false }));
      if (!result.ok) {
        toast.error(errors("unknown"));
        return;
      }
      onSaved({ name: name.trim(), subjectId, topic: topic.trim() || null });
      onClose();
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t("edit")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-name`}>{t("name")}</Label>
            <Input id={`${id}-name`} value={name} maxLength={200} required onChange={(event) => setName(event.target.value)} />
          </div>
          <SubjectPicker subjects={subjects} value={subjectId} onChange={setSubjectId} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-topic`}>{common("topic")}</Label>
            <Input
              id={`${id}-topic`}
              value={topic}
              maxLength={120}
              placeholder={t("topicHint")}
              onChange={(event) => setTopic(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {common("cancel")}
            </Button>
            <Button type="submit" disabled={pending || !name.trim()}>
              {common("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface DeleteProps {
  document: LibraryDocument;
  onClose: () => void;
  onDeleted: () => void;
}

export function DeleteDocumentDialog({ document, onClose, onDeleted }: DeleteProps) {
  const t = useTranslations("library");
  const common = useTranslations("common");
  const errors = useTranslations("errors");
  const [pending, startTransition] = useTransition();

  return (
    <AlertDialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("deleteTitle", { name: document.name })}</AlertDialogTitle>
          <AlertDialogDescription>{t("deleteBody")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{common("cancel")}</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await deleteDocument(document.id).catch(() => ({ ok: false }));
                if (!result.ok) {
                  toast.error(errors("unknown"));
                  return;
                }
                toast(t("deleted"));
                onDeleted();
                onClose();
              })
            }
          >
            {common("delete")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
