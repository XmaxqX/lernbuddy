import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { billingEnabled } from "@/lib/billing/enabled";
import { WITHDRAWAL_PATH } from "@/lib/legal/withdrawal";
import { cn } from "@/lib/utils";

/** What has to be one tap away on every page. The withdrawal link, too, as soon as there is something to buy. */
export async function LegalFooter({ className }: { className?: string }) {
  const t = await getTranslations("legal");
  const links = [
    { href: "/impressum", label: t("imprint") },
    { href: "/datenschutz", label: t("privacy") },
    { href: "/agb", label: t("terms") },
    ...(billingEnabled() ? [{ href: WITHDRAWAL_PATH, label: t("withdraw") }] : []),
  ];
  return (
    <footer className={cn("mx-auto w-full border-t px-4 pt-4 pb-5 text-sm text-muted-foreground", className)}>
      <p>{t("aiNote")}</p>
      <nav aria-label={t("footer")}>
        <ul className="-mx-2 mt-1 flex flex-wrap">
          {links.map(({ href, label }) => (
            <li key={href}>
              <Link href={href} className="inline-flex min-h-11 items-center rounded-md px-2 underline underline-offset-4 hover:text-foreground">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
