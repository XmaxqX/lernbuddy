"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";

import { finishWithdrawal } from "@/app/actions/withdrawal";
import { MarginList, MarginRow } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import type { OpenWithdrawal } from "@/lib/legal/withdrawals";

/** What people withdrew from, and how much goes back. The refund itself happens in Stripe. */
export function Withdrawals({ list }: { list: OpenWithdrawal[] }) {
  const t = useTranslations("admin");
  const legal = useTranslations("legal");
  const errors = useTranslations("errors");
  const format = useFormatter();
  const [pending, startTransition] = useTransition();
  const day = (date: string) => format.dateTime(new Date(date), { dateStyle: "medium", timeStyle: "short" });

  return (
    <>
      <p className="mb-3 max-w-xl leading-relaxed text-muted-foreground">{t("withdrawalsHint")}</p>
      <MarginList>
        {list.map(({ id, name, email, orderNumber, credits, receivedAt, mailed, order }) => (
          <MarginRow key={id} margin={format.dateTime(new Date(receivedAt), "dayMonth")}>
            <p className="font-medium wrap-break-word">
              {name}, {email}
            </p>
            <p>{credits === null ? legal("wholeOrder", { order: orderNumber }) : legal("partOfOrder", { count: credits, order: orderNumber })}</p>
            {order ? (
              <>
                <p className="text-sm text-muted-foreground">{t("withdrawalTimes", { bought: order.paidAt ? day(order.paidAt) : "–", received: day(receivedAt) })}</p>
                <p className="mt-1 font-semibold">
                  {t("withdrawalRefund", {
                    amount: format.number(order.refund.cents / 100, { style: "currency", currency: "EUR" }),
                    left: String(order.refund.credits),
                    total: String(order.credits),
                  })}
                </p>
              </>
            ) : (
              <p className="text-redpen">{t("withdrawalUnknown")}</p>
            )}
            {mailed ? null : <p className="text-redpen">{t("withdrawalNotMailed")}</p>}
            <div className="mt-2.5 flex flex-wrap gap-2">
              {order?.paymentUrl ? (
                <Button asChild size="sm" variant="outline">
                  <a href={order.paymentUrl} target="_blank" rel="noreferrer">
                    {t("openInStripe")}
                  </a>
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const { ok } = await finishWithdrawal(id).catch(() => ({ ok: false }));
                    if (!ok) toast.error(errors("unknown"));
                  })
                }
              >
                {t("withdrawalDone")}
              </Button>
            </div>
          </MarginRow>
        ))}
      </MarginList>
    </>
  );
}
