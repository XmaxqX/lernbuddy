import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { LegalSections } from "@/components/legal/legal-text";
import { WithdrawalForm } from "@/components/legal/withdrawal-form";
import { getCurrentUser } from "@/lib/auth";
import { withdrawalForm, withdrawalInstructions } from "@/lib/legal/withdrawal";
import { publicEnv } from "@/lib/public-env";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("legal");
  return { title: t("withdraw") };
}

/** The withdrawal function the law asks for: without an account, two steps, and a receipt at once. */
export default async function WithdrawalPage() {
  const [locale, t, known] = await Promise.all([getLocale(), getTranslations("legal"), whatWeKnow()]);
  const instructions = withdrawalInstructions(locale);
  const form = withdrawalForm(locale);
  return (
    <article>
      <h1 className="text-4xl font-bold tracking-tight">{t("withdraw")}</h1>
      <WithdrawalForm {...known} contactEmail={publicEnv.contactEmail} />

      <div className="print:hidden">
        <h2 className="mt-14 border-t pt-8 text-2xl font-bold tracking-tight">{instructions.title}</h2>
        <div className="-mt-3">
          <LegalSections sections={[...instructions.sections, { title: form.title, paragraphs: [form.hint, ...form.lines] }]} />
        </div>
      </div>
    </article>
  );
}

/** Students who are signed in don't have to look anything up. */
async function whatWeKnow(): Promise<{ name: string; email: string; orderNumber: string }> {
  const user = await getCurrentUser();
  if (!user) return { name: "", email: "", orderNumber: "" };
  const supabase = await createClient();
  const [{ data: profile }, { data: order }] = await Promise.all([
    supabase.from("profiles").select("display_name").maybeSingle(),
    supabase.from("purchases").select("order_number").in("status", ["paid", "partly_refunded"]).order("paid_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  return { name: profile?.display_name ?? "", email: user.email ?? "", orderNumber: order?.order_number ?? "" };
}
