import { Settings } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { LegalFooter } from "./legal-footer";
import { BottomNav, SideNav } from "./nav";
import { LogoMark, Wordmark } from "./wordmark";

interface AppFrameProps {
  children: ReactNode;
  admin: boolean;
  /** Hides the phone header and tab bar: the chat needs the full height. */
  focus?: boolean;
  /** Right side of the header, e.g. the credit balance. */
  status?: ReactNode;
}

export async function AppFrame({ children, admin, focus = false, status }: AppFrameProps) {
  const t = await getTranslations("nav");
  return (
    <div className="flex min-h-dvh flex-1 flex-col md:flex-row">
      <a
        href="#content"
        className="sr-only z-50 rounded-md bg-foreground px-4 py-2 text-background focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t("skipToContent")}
      </a>

      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 overflow-y-auto border-r px-3 py-5 md:flex">
        <Link href="/home" className="px-3">
          <Wordmark />
        </Link>
        <SideNav admin={admin} />
        <div className="mt-auto px-3">{status}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {focus ? null : (
          <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b bg-background px-4 md:hidden">
            <Link href="/home" aria-label="Lernbuddy" className="rounded-md">
              <LogoMark />
            </Link>
            <div className="flex items-center">
              {status}
              <Link href="/settings" aria-label={t("settings")} className="-mr-2.5 grid size-11 place-items-center rounded-md hover:bg-muted">
                <Settings aria-hidden className="size-5.5" strokeWidth={1.75} />
              </Link>
            </div>
          </header>
        )}
        <main id="content" tabIndex={-1} className={cn("flex flex-1 flex-col outline-none", !focus && "pb-20 md:pb-0")}>
          {children}
          {focus ? null : <LegalFooter className="mt-auto max-w-3xl md:px-8" />}
        </main>
        {focus ? null : <BottomNav />}
      </div>
    </div>
  );
}
