"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { SubjectPicker } from "@/components/subjects/subject-picker";
import { SubjectTag } from "@/components/subjects/subject-tag";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Subject } from "@/lib/subjects";

export interface MaterialOption {
  id: string;
  name: string;
  topic: string | null;
  subjectId: string | null;
}

interface MaterialFieldsProps {
  subjects: Subject[];
  documents: MaterialOption[];
  subjectId: string | null;
  documentIds: string[];
  onSubject: (subjectId: string | null) => void;
  onDocuments: (documentIds: string[]) => void;
}

/** Subject and documents, used in the chat settings and before a call. */
export function MaterialFields({ subjects, documents, subjectId, documentIds, onSubject, onDocuments }: MaterialFieldsProps) {
  const t = useTranslations("chat");
  // Documents of the chosen subject first, the rest stays reachable below.
  const sorted = [...documents].sort((a, b) => Number(b.subjectId === subjectId) - Number(a.subjectId === subjectId));

  return (
    <div className="flex flex-col gap-5">
      <SubjectPicker subjects={subjects} value={subjectId} onChange={onSubject} />
      <fieldset>
        <legend className="mb-1.5 font-medium">{t("material")}</legend>
        {documents.length === 0 ? (
          <p className="text-muted-foreground">
            {t("noMaterial")}{" "}
            <Link href="/library" className="text-primary underline underline-offset-4">
              {t("toLibrary")}
            </Link>
          </p>
        ) : (
          <>
            <p className="mb-1 text-sm text-muted-foreground">
              {documentIds.length === 0 ? t("allMaterial") : t("usingMaterial", { count: documentIds.length })}
            </p>
            <ul className="max-h-[38dvh] overflow-y-auto border-y">
              {sorted.map((document) => {
                const subject = subjects.find((item) => item.id === document.subjectId);
                return (
                  <li key={document.id} className="border-b last:border-b-0">
                    <label className="flex min-h-13 cursor-pointer items-center gap-3 py-2 pr-1">
                      <Checkbox
                        checked={documentIds.includes(document.id)}
                        onCheckedChange={(checked) =>
                          onDocuments(checked ? [...documentIds, document.id] : documentIds.filter((id) => id !== document.id))
                        }
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{document.name}</span>
                        <span className="flex min-w-0 gap-3 text-sm text-muted-foreground">
                          {subject ? <SubjectTag subject={subject} /> : null}
                          {document.topic ? <span className="truncate">{document.topic}</span> : null}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </fieldset>
    </div>
  );
}

interface MaterialSheetProps extends MaterialFieldsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MaterialSheet({ open, onOpenChange, ...fields }: MaterialSheetProps) {
  const t = useTranslations("chat");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] max-w-2xl gap-0 overflow-y-auto rounded-t-xl pb-[env(safe-area-inset-bottom)]">
        <SheetHeader className="pt-5">
          <SheetTitle>{t("settings")}</SheetTitle>
          <SheetDescription>{t("settingsIntro")}</SheetDescription>
        </SheetHeader>
        <div className="px-4 pt-1 pb-5">
          <MaterialFields {...fields} />
          <Button className="mt-5 w-full" onClick={() => onOpenChange(false)}>
            {t("done")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
