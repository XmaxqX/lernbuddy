import type { Locale } from "@/i18n/config";
import { getFormats } from "@/i18n/formats";
import { getMessages } from "@/i18n/messages";

/** Private windows and some embedded views have no storage. */
const memory = {
  read(key: string) {
    try {
      return localStorage.getItem(`lernbuddy-demo-${key}`);
    } catch {
      return null;
    }
  },
  write(key: string, value: string) {
    try {
      localStorage.setItem(`lernbuddy-demo-${key}`, value);
    } catch {
      // see above
    }
  },
};

function firstLocale(): Locale {
  const value = memory.read("locale");
  if (value === "de" || value === "en") return value;
  return navigator.language.toLowerCase().startsWith("en") ? "en" : "de";
}

let locale = firstLocale();

/** Who answers in the chat: a free AI, or the prepared lesson. Null until the visitor has decided. */
export type Tutor = "ai" | "script";
const storedTutor = memory.read("tutor");
let tutor: Tutor | null = storedTutor === "ai" || storedTutor === "script" ? storedTutor : null;

/** What cookies and the login hold in the real app. */
export const session = {
  signedIn: false,
  /** "Start for free" leads straight to the sample student. */
  skipLogin: true,
  admin: false,
  get locale(): Locale {
    return locale;
  },
  set locale(value: Locale) {
    locale = value;
    memory.write("locale", value);
  },
  get tutor(): Tutor | null {
    return tutor;
  },
  set tutor(value: Tutor) {
    tutor = value;
    memory.write("tutor", value);
  },
};

export function intl() {
  return {
    locale,
    messages: getMessages(locale),
    formats: getFormats(locale),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    now: new Date(),
  };
}
