import { getTranslations } from "next-intl/server";

import { Wordmark } from "@/components/shell/wordmark";

/**
 * Inline, because without a connection the page's other scripts may be missing.
 * Asks instead of only listening: "online" often comes before the network works.
 */
const GO_ON = `if (location.pathname !== "/offline") {
  const check = () => fetch("/offline", { method: "HEAD", cache: "no-store" }).then((answer) => answer.ok && location.reload(), () => {});
  addEventListener("online", check);
  setInterval(check, 4000);
}`;

/** The service worker shows this under the address the student asked for. */
export default async function OfflinePage() {
  const t = await getTranslations("errors");
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-3 px-4 py-16">
      <Wordmark className="mb-6" />
      <h1 className="text-3xl font-bold">{t("offlineTitle")}</h1>
      <p className="leading-relaxed">{t("offlineBody")}</p>
      <script dangerouslySetInnerHTML={{ __html: GO_ON }} />
    </main>
  );
}
