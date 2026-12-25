import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { Shelf } from "@/components/notes/shelf";
import { EmptyPage, Page } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { countDueCards, listNoteSubjects, nextCardDue } from "@/lib/data/notes";
import { listSubjects } from "@/lib/data/subjects";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("notes");
  return { title: t("title") };
}

export default async function NotesPage() {
  const [t, overview, subjects, due, nextDue] = await Promise.all([
    getTranslations("notes"),
    listNoteSubjects(),
    listSubjects(),
    countDueCards(),
    nextCardDue(),
  ]);
  const books = overview
    .map((book) => ({ ...book, subject: subjects.find((subject) => subject.id === book.subjectId) ?? null }))
    .sort((a, b) => Number(!a.subject) - Number(!b.subject) || (a.subject?.name ?? "").localeCompare(b.subject?.name ?? ""));

  return (
    <Page title={t("title")} intro={t("intro")}>
      {books.length === 0 ? (
        <EmptyPage
          title={t("emptyTitle")}
          action={
            <Button asChild>
              <Link href="/chat">{t("emptyAction")}</Link>
            </Button>
          }
        >
          {t("emptyBody")}
        </EmptyPage>
      ) : (
        <Shelf books={books} />
      )}
      {nextDue ? (
        <div className="mt-6 flex items-center justify-between gap-4 border-y py-3">
          <div>
            <h2 className="text-lg font-semibold">{t("cards")}</h2>
            <p className="text-muted-foreground">{t("cardsDue", { count: due })}</p>
          </div>
          <Button asChild variant={due > 0 ? "default" : "outline"}>
            <Link href="/notes/cards">{t("practise")}</Link>
          </Button>
        </div>
      ) : null}
    </Page>
  );
}
