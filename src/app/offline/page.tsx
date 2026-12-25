import { getTranslations } from "next-intl/server";

import { Wordmark } from "@/components/shell/wordmark";

export default async function OfflinePage() {
  const t = await getTranslations("errors");
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-3 px-4 py-16">
      <Wordmark className="mb-6" />
      <h1 className="text-3xl font-bold">{t("offlineTitle")}</h1>
      <p className="leading-relaxed">{t("offlineBody")}</p>
    </main>
  );
}
