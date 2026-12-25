"use client";

import { Shield } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

import { type NavItem, navItems } from "./nav-items";

function useActive(items: NavItem[]) {
  const pathname = usePathname();
  // The longest matching entry wins, so /notes/cards marks flashcards and not notes too.
  const best = items
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return (item: NavItem) => item.href === best?.href;
}

const tabs = navItems.filter((item) => item.tab);

export function BottomNav() {
  const t = useTranslations("nav");
  const isActive = useActive(tabs);

  return (
    <nav aria-label={t("label")} className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t bg-background md:hidden">
      <ul className="mx-auto flex max-w-lg">
        {tabs.map((item) => {
          const active = isActive(item);
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 text-xs",
                  active ? "font-semibold text-foreground" : "text-muted-foreground",
                )}
              >
                <item.icon aria-hidden className="size-6" strokeWidth={active ? 2.25 : 1.75} />
                <span className={cn("px-1", active && "marked")}>{t(item.label)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SideNav({ admin }: { admin: boolean }) {
  const t = useTranslations("nav");
  const isActive = useActive(navItems);
  const pathname = usePathname();
  const adminActive = pathname.startsWith("/admin");

  return (
    <nav aria-label={t("label")}>
      <ul className="flex flex-col gap-0.5">
        {navItems.map((item) => {
          const active = isActive(item);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn("flex h-11 items-center gap-3 rounded-md px-3 hover:bg-muted", active && "font-semibold")}
              >
                <item.icon aria-hidden className="size-5" strokeWidth={active ? 2.25 : 1.75} />
                <span className={cn("px-1", active && "marked")}>{t(item.label)}</span>
              </Link>
            </li>
          );
        })}
        {admin ? (
          <li>
            <Link
              href="/admin"
              aria-current={adminActive ? "page" : undefined}
              className={cn("flex h-11 items-center gap-3 rounded-md px-3 hover:bg-muted", adminActive && "font-semibold")}
            >
              <Shield aria-hidden className="size-5" strokeWidth={1.75} />
              <span className={cn("px-1", adminActive && "marked")}>{t("admin")}</span>
            </Link>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
