import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { DeleteAccount } from "@/components/settings/delete-account";
import { ProfileForm } from "@/components/settings/profile-form";
import { SubjectList } from "@/components/settings/subject-list";
import { Page, Section } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { isAdmin, requireUser } from "@/lib/auth";
import { getProfile } from "@/lib/data/profile";
import { listSubjects } from "@/lib/data/subjects";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings");
  return { title: t("title") };
}

export default async function SettingsPage() {
  const [user, t, nav, profile, subjects] = await Promise.all([
    requireUser(),
    getTranslations("settings"),
    getTranslations("nav"),
    getProfile(),
    listSubjects(),
  ]);
  const admin = await isAdmin(user);
  return (
    <Page
      title={t("title")}
      intro={user.email ? t("signedInAs", { email: user.email }) : undefined}
      actions={
        <form action="/auth/signout" method="post">
          <Button type="submit" variant="outline">
            {t("signOut")}
          </Button>
        </form>
      }
    >
      {admin ? (
        <p className="mt-4 md:hidden">
          <Link href="/admin" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
            {nav("admin")}
          </Link>
        </p>
      ) : null}
      <ProfileForm profile={profile} />
      <SubjectList subjects={subjects} />

      <Section title={t("data")}>
        <div className="flex max-w-xl flex-col gap-7">
          <div>
            <h3 className="font-semibold">{t("exportTitle")}</h3>
            <p className="mt-1 leading-relaxed">{t("exportBody")}</p>
            <Button asChild variant="outline" className="mt-3">
              <a href="/api/account/export" download>
                {t("exportAction")}
              </a>
            </Button>
          </div>
          <div>
            <h3 className="font-semibold">{t("deleteTitle")}</h3>
            <p className="mt-1 mb-3 leading-relaxed">{t("deleteBody")}</p>
            <DeleteAccount />
          </div>
          <Link href="/datenschutz" className="inline-flex min-h-11 items-center self-start text-primary underline underline-offset-4">
            {t("privacy")}
          </Link>
        </div>
      </Section>
    </Page>
  );
}
