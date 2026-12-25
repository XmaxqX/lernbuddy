import Link from "next/link";
import { useTranslations } from "next-intl";

import { Page, Section } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import type { CallState, CallTurn } from "@/lib/voice/types";

import { TurnList } from "./transcript";

interface AfterCallProps {
  call: CallState;
  connectedSeconds: number;
  turns: CallTurn[];
}

export function AfterCall({ call, connectedSeconds, turns }: AfterCallProps) {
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
          <Link href="/home">{t("home")}</Link>
        </Button>
      </div>
      <Section title={t("transcript")}>
        {turns.length === 0 ? (
          <p className="text-muted-foreground">{t("noTranscript")}</p>
        ) : (
          <div className="sheet -mx-4 border-y md:mx-0">
            <TurnList turns={turns} />
          </div>
        )}
      </Section>
    </Page>
  );
}
