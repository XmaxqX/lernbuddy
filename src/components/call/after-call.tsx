import Link from "next/link";
import { useTranslations } from "next-intl";

import { Page } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import type { CallState } from "@/lib/voice/types";

/** For calls too short to have notes: what happened, and what became of the credit. */
export function AfterCall({ call, connectedSeconds }: { call: CallState; connectedSeconds: number }) {
  const t = useTranslations("call");
  const minutes = Math.round(connectedSeconds / 60);
  const failed = call.status === "failed";
  const intro = failed
    ? connectedSeconds > 0
      ? t("droppedBody")
      : t("failedBody")
    : call.endReason === "grace_expired"
      ? t("expiredBody", { minutes })
      : t("doneBody", { minutes });

  return (
    <Page title={failed ? t("failedTitle") : t("doneTitle")} intro={intro}>
      {call.refunded ? <p className="mt-3 font-medium text-correct">{t("refunded")}</p> : null}
      <div className="mt-6 flex flex-wrap gap-2">
        <Button asChild>
          <Link href="/call">{t("callAgain")}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/chat">{t("chatInstead")}</Link>
        </Button>
      </div>
    </Page>
  );
}
