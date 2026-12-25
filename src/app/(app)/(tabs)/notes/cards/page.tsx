import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { z } from "zod";

import { CardReview } from "@/components/notes/card-review";
import { EmptyPage, Page } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { listCards, nextCardDue } from "@/lib/data/notes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("notes");
  return { title: t("reviewTitle") };
}

/** Due cards. ?session=<id> shows the cards of one session, ?all=1 also those that aren't due. */
export default async function CardsPage({ searchParams }: PageProps<"/notes/cards">) {
  const params = await searchParams;
  const session = z.uuid().safeParse(params.session);
  const all = params.all === "1";
  const [t, format, cards] = await Promise.all([
    getTranslations("notes"),
    getFormatter(),
    listCards({ summaryId: session.success ? session.data : undefined, all }),
  ]);

  if (cards.length === 0) {
    const next = await nextCardDue();
    return (
      <Page title={t("reviewTitle")}>
        <EmptyPage
          title={t(next ? "noneDue" : "noCards")}
          action={
            <Button asChild variant={next ? "outline" : "default"}>
              <Link href={next ? "/notes/cards?all=1" : "/notes"}>{t(next ? "practiseAnyway" : "toNotes")}</Link>
            </Button>
          }
        >
          {next ? t("noneDueBody", { day: format.dateTime(new Date(next), { weekday: "long", day: "numeric", month: "long" }) }) : t("noCardsBody")}
        </EmptyPage>
      </Page>
    );
  }
  return (
    <Page title={t("reviewTitle")}>
      <CardReview key={JSON.stringify(params)} cards={cards} />
    </Page>
  );
}
