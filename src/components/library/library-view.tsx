"use client";

import { Camera, EllipsisVertical, Upload, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { EmptyPage, MarginList, MarginRow, Page } from "@/components/shell/page";
import { SubjectFilter } from "@/components/subjects/subject-filter";
import { SubjectTag } from "@/components/subjects/subject-tag";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { LibraryDocument } from "@/lib/data/documents";
import { ACCEPT_DOCUMENTS, ACCEPT_IMAGES, isImageMime } from "@/lib/documents/types";
import type { Subject } from "@/lib/subjects";

import { DeleteDocumentDialog, EditDocumentDialog } from "./document-dialogs";
import { useUploads } from "./use-uploads";

const POLL_MS = 2500;
const KNOWN_PROBLEMS = [
  "password",
  "corrupt",
  "no_text",
  "too_long",
  "wrong_type",
  "reading_failed",
  "missing_file",
  "too_big",
  "upload",
] as const;
type Problem = (typeof KNOWN_PROBLEMS)[number];

function asProblem(code: string | null): Problem {
  return (KNOWN_PROBLEMS as readonly string[]).includes(code ?? "") ? (code as Problem) : "reading_failed";
}

interface LibraryViewProps {
  initialDocuments: LibraryDocument[];
  subjects: Subject[];
}

export function LibraryView({ initialDocuments, subjects }: LibraryViewProps) {
  const t = useTranslations("library");
  const router = useRouter();
  const [documents, setDocuments] = useState(initialDocuments);
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [editing, setEditing] = useState<LibraryDocument | null>(null);
  const [deleting, setDeleting] = useState<LibraryDocument | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/documents").catch(() => null);
    if (!response?.ok) return;
    const body = (await response.json()) as { documents: LibraryDocument[] };
    setDocuments(body.documents);
  }, []);
  const onRegistered = useCallback(() => void refresh(), [refresh]);
  const { uploads, upload, dismiss } = useUploads(onRegistered);

  const busy = documents.some((document) => document.status === "uploaded" || document.status === "processing");
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [busy, refresh]);

  const usedSubjects = subjects.filter((subject) => documents.some((document) => document.subjectId === subject.id));
  const visible = subjectId ? documents.filter((document) => document.subjectId === subjectId) : documents;

  function pick(files: FileList | null) {
    if (files?.length) void upload(files, subjectId);
  }

  async function retry(document: LibraryDocument) {
    setDocuments((list) => list.map((item) => (item.id === document.id ? { ...item, status: "uploaded", problem: null } : item)));
    const response = await fetch(`/api/documents/${document.id}/retry`, { method: "POST" }).catch(() => null);
    if (!response?.ok) toast.error(t("error_reading_failed"));
    void refresh();
  }

  const buttons: ReactNode = (
    <>
      <Button onClick={() => fileInput.current?.click()}>
        <Upload aria-hidden />
        {t("choose")}
      </Button>
      <Button variant="outline" onClick={() => cameraInput.current?.click()}>
        <Camera aria-hidden />
        {t("photo")}
      </Button>
    </>
  );

  return (
    <div
      className="relative flex-1"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        pick(event.dataTransfer.files);
      }}
    >
      <Page title={t("title")} intro={t("intro")}>
        <div className="mt-5 flex flex-wrap items-center gap-2">{buttons}</div>
        <p className="mt-3 text-sm text-muted-foreground">{t("limits")}</p>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept={ACCEPT_DOCUMENTS}
          onChange={(event) => {
            pick(event.target.files);
            event.target.value = "";
          }}
        />
        <input
          ref={cameraInput}
          type="file"
          hidden
          accept={ACCEPT_IMAGES}
          capture="environment"
          onChange={(event) => {
            pick(event.target.files);
            event.target.value = "";
          }}
        />

        {documents.length === 0 && uploads.length === 0 ? (
          <EmptyPage title={t("emptyTitle")}>{t("emptyBody")}</EmptyPage>
        ) : (
          <>
            <div className="mt-6">
              <SubjectFilter label={t("filter")} subjects={usedSubjects} value={subjectId} onChange={setSubjectId} />
            </div>
            <MarginList className="mt-2">
              {uploads.map((item) => (
                <MarginRow key={item.id}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{item.name}</p>
                      {item.error ? (
                        <p role="alert" className="text-redpen">
                          {t(`error_${asProblem(item.error)}`)}
                        </p>
                      ) : (
                        <>
                          <p className="text-muted-foreground tabular-nums">
                            {item.percent >= 100 ? t("registering") : t("uploading", { percent: String(item.percent) })}
                          </p>
                          <div className="mt-2 h-1 bg-secondary">
                            <div className="h-full bg-primary transition-[width]" style={{ width: `${item.percent}%` }} />
                          </div>
                        </>
                      )}
                    </div>
                    {item.error ? (
                      <Button variant="ghost" size="icon" aria-label={t("dismiss")} onClick={() => dismiss(item.id)}>
                        <X aria-hidden />
                      </Button>
                    ) : null}
                  </div>
                </MarginRow>
              ))}
              {visible.map((document) => (
                <DocumentRow
                  key={document.id}
                  document={document}
                  subject={subjects.find((subject) => subject.id === document.subjectId)}
                  onEdit={() => setEditing(document)}
                  onDelete={() => setDeleting(document)}
                  onRetry={() => void retry(document)}
                />
              ))}
            </MarginList>
          </>
        )}
      </Page>

      {dragging ? (
        <div className="pointer-events-none absolute inset-3 grid place-items-center rounded-lg border-2 border-dashed border-primary bg-background/90">
          <p className="font-heading text-2xl font-semibold text-primary">{t("drop")}</p>
        </div>
      ) : null}

      {editing ? (
        <EditDocumentDialog
          document={editing}
          subjects={subjects}
          onClose={() => setEditing(null)}
          onSaved={(values) => {
            setDocuments((list) => list.map((item) => (item.id === editing.id ? { ...item, ...values } : item)));
            router.refresh();
          }}
        />
      ) : null}
      {deleting ? (
        <DeleteDocumentDialog
          document={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => setDocuments((list) => list.filter((item) => item.id !== deleting.id))}
        />
      ) : null}
    </div>
  );
}

interface DocumentRowProps {
  document: LibraryDocument;
  subject: Subject | undefined;
  onEdit: () => void;
  onDelete: () => void;
  onRetry: () => void;
}

function DocumentRow({ document, subject, onEdit, onDelete, onRetry }: DocumentRowProps) {
  const t = useTranslations("library");
  const common = useTranslations("common");
  const size =
    document.pageCount !== null
      ? t("pages", { count: String(document.pageCount) })
      : isImageMime(document.mime)
        ? t("photoShort")
        : t("textShort");

  return (
    <MarginRow margin={document.status === "ready" ? size : null}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-medium break-words">{document.name}</p>
          {document.status === "failed" ? (
            <div role="status">
              <p className="mt-0.5 leading-relaxed text-redpen">{t(`error_${asProblem(document.problem)}`)}</p>
              {document.problem === "reading_failed" ? (
                <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
                  {common("retry")}
                </Button>
              ) : null}
            </div>
          ) : document.status === "ready" ? (
            <>
              <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-3 text-muted-foreground">
                {subject ? <SubjectTag subject={subject} /> : null}
                {document.topic ? <span className="min-w-0 break-words">{document.topic}</span> : null}
              </p>
              {document.problem === "partial" ? <p className="mt-1 text-sm">{t("noticePartial")}</p> : null}
            </>
          ) : (
            <p role="status" className="mt-0.5 text-muted-foreground">
              {t(`status_${document.status}`)}
            </p>
          )}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="-mr-2" aria-label={t("actions", { name: document.name })}>
              <EllipsisVertical aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            {document.status === "ready" ? (
              <DropdownMenuItem asChild>
                <Link href={`/chat?document=${document.id}`}>{t("ask")}</Link>
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem asChild>
              <a href={`/api/documents/${document.id}/file`} target="_blank" rel="noreferrer">
                {t("open")}
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onEdit}>{t("edit")}</DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              {common("delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </MarginRow>
  );
}
