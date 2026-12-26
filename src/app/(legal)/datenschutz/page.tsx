import type { Metadata } from "next";
import { getLocale } from "next-intl/server";

import { LegalText } from "@/components/legal/legal-text";
import { googleSignInEnabled } from "@/lib/auth";
import { privacyPolicy } from "@/lib/legal/privacy";
import { listProcessors } from "@/lib/legal/processors";
import { LEGAL_AS_OF } from "@/lib/legal/text";
import { publicEnv } from "@/lib/public-env";

async function policy() {
  const [locale, googleSignIn] = await Promise.all([getLocale(), googleSignInEnabled()]);
  return { locale, text: privacyPolicy(locale, { minAge: publicEnv.minAge, processors: listProcessors(locale), googleSignIn }) };
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await policy()).text.title };
}

export default async function PrivacyPage() {
  const { locale, text } = await policy();
  return <LegalText text={text} asOf={LEGAL_AS_OF[locale]} />;
}
