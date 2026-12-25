import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";

import { CreditPacks } from "@/components/credits/credit-packs";
import { MarginList, MarginRow, Page, Section } from "@/components/shell/page";
import { requireUser } from "@/lib/auth";
import { CREDIT_PACKS, getBalance } from "@/lib/credits";
import { serverEnv } from "@/lib/env";
import { publicEnv } from "@/lib/public-env";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("credits");
  return { title: t("title") };
}

export default async function CreditsPage() {
  const user = await requireUser();
  const [t, format, balance, supabase] = await Promise.all([
    getTranslations("credits"),
    getFormatter(),
    getBalance(user.id),
    createClient(),
  ]);
  const { data: rows, error } = await supabase
    .from("credit_ledger")
    .select("id, delta, reason, created_at")
    .neq("reason", "consume")
    .order("id", { ascending: false })
    .limit(50);
  if (error) throw error;

  return (
    <Page title={t("balance", { count: balance })} intro={t("explain")}>
      <Section title={t("buyTitle")}>
        {serverEnv().CREDITS_STUB_PURCHASES ? (
          <>
            <CreditPacks packs={CREDIT_PACKS} />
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
              <MarginRow key={row.id} margin={format.dateTime(new Date(row.created_at), { day: "numeric", month: "numeric" })}>
                <div className="flex items-baseline justify-between gap-4">
                  <span>{row.reason === "consume" ? null : t(`reason_${row.reason}`)}</span>
                  <span className="font-heading text-lg font-semibold tabular-nums">
                    {format.number(row.delta, { signDisplay: "always" })}
                  </span>
                </div>
              </MarginRow>
            ))}
          </MarginList>
        )}
      </Section>
    </Page>
  );
}
