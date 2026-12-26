import type { Metadata } from "next";
import { getLocale } from "next-intl/server";

import { LegalText } from "@/components/legal/legal-text";
import { billingEnabled } from "@/lib/billing/enabled";
import { terms } from "@/lib/legal/terms";
import { LEGAL_AS_OF } from "@/lib/legal/text";
import { publicEnv } from "@/lib/public-env";

async function text() {
  return terms(await getLocale(), { minAge: publicEnv.minAge, sells: billingEnabled() });
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await text()).title };
}

export default async function TermsPage() {
  return <LegalText text={await text()} asOf={LEGAL_AS_OF[await getLocale()]} />;
}
