"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";

import { setLocale } from "@/app/actions/locale";
import { type Locale, locales } from "@/i18n/config";
import { cn } from "@/lib/utils";

const labels: Record<Locale, "german" | "english"> = { de: "german", en: "english" };

export function LanguageSwitch({ className }: { className?: string }) {
  const t = useTranslations("common");
  const active = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div role="group" aria-label={t("switchLanguage")} className={cn("flex items-center", className)}>
      {locales.map((locale) => (
        <button
          key={locale}
          type="button"
          lang={locale}
          aria-label={`${locale.toUpperCase()}: ${t(labels[locale])}`}
          aria-pressed={locale === active}
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              await setLocale(locale);
              router.refresh();
            })
          }
          className="grid h-11 min-w-10 place-items-center px-1.5 text-base font-medium disabled:opacity-60"
        >
          <span className={cn("px-1.5", locale === active ? "marked" : "text-muted-foreground")}>{locale.toUpperCase()}</span>
        </button>
      ))}
    </div>
  );
}
