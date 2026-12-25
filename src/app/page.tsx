import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { MarginDemo } from "@/components/landing/margin-demo";
import { LanguageSwitch } from "@/components/shell/language-switch";
import { Wordmark } from "@/components/shell/wordmark";
import { Button } from "@/components/ui/button";

export default async function LandingPage({ searchParams }: PageProps<"/">) {
  const [t, params] = await Promise.all([getTranslations("landing"), searchParams]);
  const parts = [
    { title: t("chatTitle"), body: t("chatBody") },
    { title: t("callTitle"), body: t("callBody") },
    { title: t("materialTitle"), body: t("materialBody") },
    { title: t("notesTitle"), body: t("notesBody") },
  ];

  return (
    <>
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-4 py-3">
        <Wordmark />
        <div className="flex items-center gap-1">
          <LanguageSwitch />
          <Button asChild variant="ghost" size="sm" className="text-base">
            <Link href="/login">{t("signIn")}</Link>
          </Button>
        </div>
      </header>

      <main className="flex-1">
        {params.deleted === "1" ? (
          <p role="status" className="border-y bg-correct-soft px-4 py-3 text-center">
            {t("deleted")}
          </p>
        ) : null}
        <div className="mx-auto w-full max-w-3xl px-4 pt-8 pb-10 md:pt-14">
          <h1 className="text-[2.6rem] leading-[1.02] font-bold tracking-tight md:text-7xl">{t("title")}</h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed">{t("intro")}</p>
          <Button asChild size="lg" className="mt-7">
            <Link href="/login">{t("start")}</Link>
          </Button>
        </div>

        <MarginDemo />

        <dl className="mx-auto grid w-full max-w-3xl gap-x-12 gap-y-7 px-4 py-12 md:grid-cols-2">
          {parts.map((part) => (
            <div key={part.title}>
              <dt className="font-heading text-xl font-semibold">{part.title}</dt>
              <dd className="mt-1 leading-relaxed text-muted-foreground">{part.body}</dd>
            </div>
          ))}
        </dl>
      </main>

      <footer className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t px-4 py-5 text-sm text-muted-foreground">
        <p>{t("aiNote")}</p>
        <Link href="/privacy" className="py-2 underline underline-offset-4">
          {t("privacy")}
        </Link>
      </footer>
    </>
  );
}
