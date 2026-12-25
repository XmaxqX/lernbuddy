import { CalendarCheck, type LucideIcon } from "lucide-react";

import type { Messages } from "@/i18n/messages";

export interface NavItem {
  href: string;
  label: Exclude<keyof Messages["nav"], "label" | "skipToContent">;
  icon: LucideIcon;
  /** Shown in the bottom bar on phones. */
  tab?: boolean;
}

export const navItems: NavItem[] = [{ href: "/home", label: "today", icon: CalendarCheck, tab: true }];
