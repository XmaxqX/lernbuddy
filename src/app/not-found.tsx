import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { Button } from "@/components/ui/button";

export default async function NotFound() {
  const t = await getTranslations("errors");
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-start justify-center gap-3 px-4 py-16">
      <h1 className="text-3xl font-bold">{t("notFoundTitle")}</h1>
      <p className="leading-relaxed">{t("notFoundBody")}</p>
      <Button asChild className="mt-3">
        <Link href="/home">{t("goHome")}</Link>
      </Button>
    </main>
  );
}
