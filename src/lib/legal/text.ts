import { publicEnv } from "../public-env";

export type LegalLocale = "de" | "en";

/** Texts may contain links: [words](/address). */
export interface LegalSection {
  title: string;
  paragraphs?: string[];
  /** A list with a name in front of every entry. */
  items?: { name: string; text: string }[];
  points?: string[];
  /** Comes after the lists. */
  closing?: string[];
}

export interface LegalText {
  title: string;
  intro?: string;
  sections: LegalSection[];
}

/** Date of the texts in this folder. Change it whenever you change what they say. */
export const LEGAL_AS_OF: Record<LegalLocale, string> = { de: "Stand: 26. Dezember 2026", en: "As of 26 December 2026" };

/** What the law wants to be there. An empty setting shows up on the page, so nobody goes live without it by accident. */
export function filled(value: string, variable: string, locale: LegalLocale): string {
  return value || (locale === "de" ? `noch nicht eingetragen (${variable})` : `not filled in yet (${variable})`);
}

export function operator(locale: LegalLocale) {
  return {
    name: filled(publicEnv.operator, "NEXT_PUBLIC_OPERATOR", locale),
    address: filled(publicEnv.operatorAddress, "NEXT_PUBLIC_OPERATOR_ADDRESS", locale),
    email: publicEnv.contactEmail
      ? `[${publicEnv.contactEmail}](mailto:${publicEnv.contactEmail})`
      : filled("", "NEXT_PUBLIC_CONTACT_EMAIL", locale),
  };
}
