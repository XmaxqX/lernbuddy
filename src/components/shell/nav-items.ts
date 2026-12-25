import { CalendarCheck, CalendarDays, FolderOpen, Layers, type LucideIcon, MessageCircle, NotebookText, Phone, Settings } from "lucide-react";

import type { Messages } from "@/i18n/messages";

export interface NavItem {
  href: string;
  label: Exclude<keyof Messages["nav"], "label" | "skipToContent">;
  icon: LucideIcon;
  /** Shown in the bottom bar on phones. */
  tab?: boolean;
}

export const navItems: NavItem[] = [
  { href: "/home", label: "today", icon: CalendarCheck, tab: true },
  { href: "/chat", label: "chat", icon: MessageCircle, tab: true },
  { href: "/call", label: "call", icon: Phone, tab: true },
  { href: "/library", label: "library", icon: FolderOpen, tab: true },
  { href: "/notes", label: "notes", icon: NotebookText, tab: true },
  { href: "/notes/cards", label: "cards", icon: Layers },
  { href: "/plan", label: "plan", icon: CalendarDays },
  { href: "/settings", label: "settings", icon: Settings },
];
