import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { UsageTable } from "@/components/admin/usage-table";
import { Withdrawals } from "@/components/admin/withdrawals";
import { GrantForm } from "@/components/credits/grant-form";
import { MarginList, MarginRow, Page, Section } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isAdmin, requireUser } from "@/lib/auth";
import { usageOfLastDays } from "@/lib/data/usage";
import { openWithdrawals } from "@/lib/legal/withdrawals";
import { createAdminClient } from "@/lib/supabase/admin";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin");
  return { title: t("title") };
}

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const user = await requireUser();
  if (!(await isAdmin(user))) notFound();

  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim() : "";
  const [t, credits, usage, withdrawals] = await Promise.all([
    getTranslations("admin"),
    getTranslations("credits"),
    usageOfLastDays(30),
    openWithdrawals(),
  ]);

  let students: { id: string; email: string; display_name: string | null; balance: number }[] = [];
  if (query.length >= 2) {
    const { data, error } = await createAdminClient().rpc("admin_find_students", { p_email: query });
    if (error) throw error;
    students = data;
  }

  return (
    <Page title={t("title")}>
      {withdrawals.length > 0 ? (
        <Section title={t("withdrawalsTitle", { count: withdrawals.length })}>
          <Withdrawals list={withdrawals} />
        </Section>
      ) : null}
      <Section title={t("findTitle")}>
        <form className="flex gap-2">
          <Input type="search" name="q" defaultValue={query} aria-label={t("find")} placeholder={t("find")} minLength={2} required />
          <Button type="submit" variant="outline">
            {t("search")}
          </Button>
        </form>
        {query && students.length === 0 ? <p className="mt-4 text-muted-foreground">{t("noResult", { query })}</p> : null}
        {students.length > 0 ? (
          <MarginList className="mt-5">
            {students.map((student) => (
              <MarginRow
                key={student.id}
                margin={<span className="font-heading text-xl font-semibold text-foreground tabular-nums">{student.balance}</span>}
              >
                <p className="font-medium break-all">{student.email}</p>
                <p className="text-sm text-muted-foreground">
                  {student.display_name ? `${student.display_name}, ` : null}
                  {credits("balance", { count: student.balance })}
                </p>
                <GrantForm studentId={student.id} />
              </MarginRow>
            ))}
          </MarginList>
        ) : null}
      </Section>
      <Section title={t("usageTitle")}>
        <UsageTable rows={usage} />
      </Section>
    </Page>
  );
}
