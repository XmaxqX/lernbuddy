import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { LanguageSwitch } from "@/components/shell/language-switch";
import { Wordmark } from "@/components/shell/wordmark";
import { googleSignInEnabled } from "@/lib/auth";
import { safeNextPath } from "@/lib/safe-path";

import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("title") };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const [t, params, google] = await Promise.all([getTranslations("auth"), searchParams, googleSignInEnabled()]);
  const next = safeNextPath(typeof params.next === "string" ? params.next : null);
  const error = params.error === "link" || params.error === "google" ? params.error : null;

  return (
    <>
      <header className="mx-auto flex w-full max-w-md items-center justify-between px-4 py-3">
        <Link href="/" className="rounded-md">
          <Wordmark />
        </Link>
        <LanguageSwitch />
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 pt-8 pb-12">
        <LoginForm next={next} initialError={error} google={google} />
        <p className="mt-10 text-sm text-muted-foreground">
          {t("privacyNote")}{" "}
          <Link href="/privacy" className="underline underline-offset-4">
            {t("privacyLink")}
          </Link>
        </p>
      </main>
    </>
  );
}
