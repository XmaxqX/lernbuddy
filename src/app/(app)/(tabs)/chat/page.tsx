import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { z } from "zod";

import { NewChat } from "@/components/chat/new-chat";
import { MarginList, MarginRow, Page, Section } from "@/components/shell/page";
import { SubjectTag } from "@/components/subjects/subject-tag";
import { listThreads } from "@/lib/chat/store";
import { listDocuments } from "@/lib/data/documents";
import { getProfile } from "@/lib/data/profile";
import { listSubjects } from "@/lib/data/subjects";
import { isLearningMode } from "@/lib/tutor/modes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("chat");
  return { title: t("title") };
}

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);

/** Links from other pages can preset ?mode=, ?subject=, ?document=, ?topic= and ?text=. */
export default async function ChatPage({ searchParams }: PageProps<"/chat">) {
  const params = await searchParams;
  const [t, modes, format, threads, documents, subjects, profile] = await Promise.all([
    getTranslations("chat"),
    getTranslations("modes"),
    getFormatter(),
    listThreads(),
    listDocuments(),
    listSubjects(),
    getProfile(),
  ]);
  const ready = documents.filter((document) => document.status === "ready");
  const document = ready.find((item) => item.id === one(params.document));
  const mode = one(params.mode);
  const subject = z.uuid().safeParse(one(params.subject));

  return (
    <Page title={t("newTitle")} intro={t("newIntro")}>
      <NewChat
        // A new preset is a new form.
        key={JSON.stringify(params)}
        initialMode={isLearningMode(mode) ? mode : profile.preferredMode}
        initialSubjectId={subjects.find((item) => item.id === subject.data)?.id ?? document?.subjectId ?? null}
        initialDocumentIds={document ? [document.id] : []}
        initialText={one(params.text)?.slice(0, 500) ?? ""}
        topic={one(params.topic)?.slice(0, 200) ?? document?.topic ?? null}
        subjects={subjects}
        documents={ready.map(({ id, name, topic, subjectId }) => ({ id, name, topic, subjectId }))}
      />

      <Section title={t("recent")}>
        {threads.length === 0 ? (
          <p className="text-muted-foreground">{t("recentEmpty")}</p>
        ) : (
          <MarginList>
            {threads.map((thread) => {
              const threadSubject = subjects.find((item) => item.id === thread.subjectId);
              return (
                <MarginRow
                  key={thread.id}
                  className="relative hover:bg-muted/60"
                  margin={format.dateTime(new Date(thread.lastMessageAt), { day: "numeric", month: "numeric" })}
                >
                  <Link href={`/chat/${thread.id}`} className="font-medium wrap-anywhere after:absolute after:inset-0">
                    {thread.title}
                  </Link>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                    {threadSubject ? <SubjectTag subject={threadSubject} /> : null}
                    {modes(thread.mode)}
                  </p>
                </MarginRow>
              );
            })}
          </MarginList>
        )}
      </Section>
    </Page>
  );
}
