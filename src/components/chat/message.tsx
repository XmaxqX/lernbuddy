"use client";

import { useTranslations } from "next-intl";
import { memo } from "react";

import type { ChatMessage } from "@/lib/chat/types";
import { type Citation, pageLabel } from "@/lib/tutor/citations";

import { Markdown } from "./markdown";

export const MessageView = memo(function MessageView({ message }: { message: ChatMessage }) {
  const t = useTranslations("chat");
  if (message.role === "student") {
    return (
      <article aria-label={t("you")} className="flex flex-col items-end gap-2 pl-10">
        {message.attachments.map((photo) =>
          photo.url ? (
            <a key={photo.path} href={photo.url} target="_blank" rel="noreferrer" className="rounded-lg">
              {/* eslint-disable-next-line @next/next/no-img-element -- private, short-lived link */}
              <img src={photo.url} alt={t("photoOf", { name: photo.name })} className="max-h-72 rounded-lg border" />
            </a>
          ) : (
            <p key={photo.path} className="text-sm text-muted-foreground">
              {t("photoOf", { name: photo.name })}
            </p>
          ),
        )}
        {message.content ? (
          <p className="rounded-lg rounded-br-[3px] bg-secondary px-3.5 py-2.5 leading-relaxed wrap-anywhere whitespace-pre-wrap text-primary">
            {message.content}
          </p>
        ) : null}
      </article>
    );
  }
  return (
    <article aria-label={t("tutor")}>
      <Markdown text={message.content} citations={message.citations} />
      <Sources citations={message.citations} />
    </article>
  );
});

/** Which document and page the numbers in the answer stand for. */
function Sources({ citations }: { citations: Citation[] }) {
  const t = useTranslations("chat");
  if (citations.length === 0) return null;
  return (
    <ul aria-label={t("sources")} className="mt-3 flex flex-col border-l-2 border-margin pl-3">
      {citations.map((citation) => {
        const page = pageLabel(citation, t("page"));
        return (
          <li key={citation.n} id={`source-${citation.n}`}>
            <a
              href={`/api/documents/${citation.documentId}/file${citation.pageStart ? `#page=${citation.pageStart}` : ""}`}
              target="_blank"
              rel="noreferrer"
              title={t("openSource", { name: citation.documentName })}
              className="flex min-h-9 items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
            >
              <span className="grid h-5 min-w-5 place-items-center rounded-sm bg-secondary px-1 text-xs font-semibold text-primary">
                {citation.n}
              </span>
              <span className="min-w-0 truncate underline decoration-border underline-offset-4">{citation.documentName}</span>
              {page ? <span className="shrink-0">{page}</span> : null}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
