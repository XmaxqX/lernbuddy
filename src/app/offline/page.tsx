import { headers } from "next/headers";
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
  const [t, sent] = await Promise.all([getTranslations("errors"), headers()]);
  // The security policy only lets scripts run that carry the nonce of this answer, see src/proxy.ts.
  const nonce = /'nonce-([^']+)'/.exec(sent.get("content-security-policy") ?? "")?.[1];
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-3 px-4 py-16">
      <Wordmark className="mb-6" />
      <h1 className="text-3xl font-bold">{t("offlineTitle")}</h1>
      <p className="leading-relaxed">{t("offlineBody")}</p>
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: GO_ON }} />
    </main>
  );
}
