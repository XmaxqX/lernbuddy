import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";

import { BuyCredits } from "@/components/credits/buy-credits";
import { CreditPacks } from "@/components/credits/credit-packs";
import { InvoicesButton } from "@/components/credits/invoices-button";
import { OrderStatus } from "@/components/credits/order-status";
import { MarginList, MarginRow, Page, Section } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { billingEnabled, stubPurchases } from "@/lib/billing/enabled";
import { CREDIT_PACKS } from "@/lib/credit-packs";
import { getBalance } from "@/lib/credits";
import { publicEnv } from "@/lib/public-env";
import { createClient } from "@/lib/supabase/server";
import { callsEnabled } from "@/lib/voice/provider";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("credits");
  return { title: t("title") };
}

export default async function CreditsPage({ searchParams }: PageProps<"/credits">) {
  const user = await requireUser();
  const orderNumber = (await searchParams).order;
  const [t, format, balance, supabase] = await Promise.all([
    getTranslations("credits"),
    getFormatter(),
    getBalance(user.id),
    createClient(),
  ]);
  const { data: rows, error } = await supabase
    .from("credit_ledger")
    .select("id, delta, reason, note, created_at")
    .neq("reason", "consume")
    .order("id", { ascending: false })
    .limit(50);
  if (error) throw error;
  const billing = billingEnabled();
  const order = billing && typeof orderNumber === "string" ? await findOrder(supabase, orderNumber) : null;
  const hasBought = rows.some((row) => row.reason === "purchase");

  return (
    <Page title={t("balance", { count: balance })} intro={t("explain")}>
      {order ? <OrderStatus order={order} /> : null}
      <Section title={t("buyTitle")}>
        {!callsEnabled() ? (
          <p className="leading-relaxed">{t("buyCallsOff")}</p>
        ) : billing ? (
          <BuyCredits />
        ) : stubPurchases() ? (
          <>
            <CreditPacks packs={CREDIT_PACKS.map((pack) => pack.credits)} />
            <p className="mt-3 text-muted-foreground">{t("buyTest")}</p>
          </>
        ) : (
          <p className="leading-relaxed">
            {publicEnv.contactEmail ? t("buyDisabledContact", { email: publicEnv.contactEmail }) : t("buyDisabled")}
          </p>
        )}
      </Section>

      <Section title={t("rulesTitle")}>
        <ul className="flex list-disc flex-col gap-2 pl-5 leading-relaxed marker:text-redpen">
          <li>{t("ruleEarly")}</li>
          <li>{t("ruleDrop")}</li>
          <li>{t("ruleRefund")}</li>
        </ul>
      </Section>

      <Section title={t("historyTitle")}>
        {rows.length === 0 ? (
          <p className="text-muted-foreground">{t("historyEmpty")}</p>
        ) : (
          <MarginList>
            {rows.map((row) => (
              <MarginRow key={row.id} margin={format.dateTime(new Date(row.created_at), "dayMonth")}>
                <div className="flex items-baseline justify-between gap-4">
                  <span>
                    {row.reason === "consume" ? null : t(row.reason === "grant" && row.delta < 0 ? "reason_correction" : `reason_${row.reason}`)}
                    {row.reason === "purchase" && row.note?.startsWith("LB-") ? (
                      <span className="block text-sm text-muted-foreground tabular-nums">{row.note}</span>
                    ) : null}
                  </span>
                  <span className="font-heading text-lg font-semibold tabular-nums">
                    {format.number(row.delta, { signDisplay: "always" })}
                  </span>
                </div>
              </MarginRow>
            ))}
          </MarginList>
        )}
        {billing && hasBought ? (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <InvoicesButton />
            <Button asChild variant="ghost">
              <Link href="/widerruf">{t("withdraw")}</Link>
            </Button>
          </div>
        ) : null}
      </Section>
    </Page>
  );
}

const STATUS = { open: "open", paid: "paid", refunded: "paid", partly_refunded: "paid", failed: "failed", expired: "failed" } as const;

async function findOrder(supabase: Awaited<ReturnType<typeof createClient>>, orderNumber: string) {
  const { data } = await supabase.from("purchases").select("order_number, credits, status").eq("order_number", orderNumber).maybeSingle();
  return data ? { orderNumber: data.order_number, credits: data.credits, status: STATUS[data.status as keyof typeof STATUS] ?? "open" } : null;
}
