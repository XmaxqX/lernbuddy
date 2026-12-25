"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { post } from "@/lib/voice/client/api";
import type { CallState } from "@/lib/voice/types";

import { ConfirmHangUp } from "./confirm-hang-up";

/** An interrupted call that can still be continued. */
export function OpenCall({ call }: { call: CallState }) {
  const t = useTranslations("call");
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [ending, startTransition] = useTransition();
  const minutes = Math.max(1, Math.floor(call.remainingSeconds / 60));

  return (
    <section className="paper-grid -mx-4 mt-6 border-y px-4 py-6 md:mx-0 md:rounded-lg md:border md:px-6">
      <h2 className="text-xl font-semibold">{t("openTitle")}</h2>
      <p className="mt-1 max-w-md leading-relaxed">{t("openBody", { minutes })}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button asChild>
          <Link href={`/call/${call.id}`}>{t("openAction")}</Link>
        </Button>
        <Button variant="outline" disabled={ending} onClick={() => setConfirming(true)}>
          {t("endCall")}
        </Button>
      </div>
      <ConfirmHangUp
        open={confirming}
        onOpenChange={setConfirming}
        remainingSeconds={call.remainingSeconds}
        interrupted
        onConfirm={() =>
          startTransition(async () => {
            await post(`/api/voice/${call.id}/end`, { reason: "student_ended", turns: [] });
            router.push(`/call/${call.id}`);
            router.refresh();
          })
        }
      />
    </section>
  );
}
