import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { LanguageSwitch } from "@/components/shell/language-switch";
import { LegalFooter } from "@/components/shell/legal-footer";
import { Wordmark } from "@/components/shell/wordmark";
import { Welcome } from "@/components/welcome/welcome";
import { getProfile } from "@/lib/data/profile";
import { publicEnv } from "@/lib/public-env";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("welcome");
  return { title: t("title") };
}

export default async function WelcomePage() {
  const profile = await getProfile();
  if (profile.consentAt && profile.onboardedAt) redirect("/home");
  return (
    <>
      <header className="mx-auto flex w-full max-w-xl items-center justify-between px-4 py-3">
        <Wordmark />
        <LanguageSwitch />
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 pt-3 pb-14">
        <Welcome consented={profile.consentAt !== null} minAge={publicEnv.minAge} name={profile.name} />
      </main>
      <LegalFooter className="max-w-xl" />
    </>
  );
}
