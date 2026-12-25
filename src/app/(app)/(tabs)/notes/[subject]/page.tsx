import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { TopicSection } from "@/components/notes/topic-section";
import { Button } from "@/components/ui/button";
import { listTopics } from "@/lib/data/notes";
import { listSubjects } from "@/lib/data/subjects";
import { coverClass, type Subject } from "@/lib/subjects";
import { cn } from "@/lib/utils";

/** /notes/<subject id>, or /notes/none for notes without a subject. */
async function findSubject(param: string): Promise<Subject | null | undefined> {
  if (param === "none") return null;
  return (await listSubjects()).find((subject) => subject.id === param);
}

export async function generateMetadata({ params }: PageProps<"/notes/[subject]">): Promise<Metadata> {
  const [t, subject] = await Promise.all([getTranslations("notes"), findSubject((await params).subject)]);
  return { title: subject?.name ?? t("title") };
}

export default async function SubjectNotesPage({ params }: PageProps<"/notes/[subject]">) {
  const subject = await findSubject((await params).subject);
  if (subject === undefined) notFound();
  const [t, topics] = await Promise.all([getTranslations("notes"), listTopics(subject?.id ?? null)]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-3 pb-10 md:px-8 md:pt-8">
      <Button asChild variant="ghost" className="-ml-3 px-3 text-muted-foreground">
        <Link href="/notes">
          <ArrowLeft aria-hidden />
          {t("title")}
        </Link>
      </Button>
      <h1 className="mt-2 flex items-center gap-3 text-3xl leading-tight font-bold tracking-tight md:text-4xl">
        <span aria-hidden className={cn("h-9 w-2.5 shrink-0 rounded-[3px]", subject ? coverClass(subject.color) : "bg-cover-grey")} />
        <span className="min-w-0 wrap-anywhere">{subject?.name ?? t("otherSubject")}</span>
      </h1>
      {topics.length === 0 ? <p className="mt-4 text-muted-foreground">{t("subjectEmpty")}</p> : null}
      {topics.map((topic) => (
        <TopicSection key={topic.topic} subjectId={subject?.id ?? null} topic={topic} />
      ))}
    </div>
  );
}
