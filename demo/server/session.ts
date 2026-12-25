import type { Locale } from "@/i18n/config";
import { getFormats } from "@/i18n/formats";
import { getMessages } from "@/i18n/messages";

const LOCALE_KEY = "lernbuddy-demo-locale";

function stored(): Locale {
  try {
    const value = localStorage.getItem(LOCALE_KEY);
    if (value === "de" || value === "en") return value;
  } catch {
    // Private windows and some embedded views have no storage.
  }
  return navigator.language.toLowerCase().startsWith("en") ? "en" : "de";
}

let locale = stored();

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
    try {
      localStorage.setItem(LOCALE_KEY, value);
    } catch {
      // see above
    }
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
