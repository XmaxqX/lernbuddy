import { session } from "../server/session";

// Cookies are a few values in memory; the language survives a reload.
export const cookies = async () => ({
  get: (name: string) => {
    if (name === "locale") return { name, value: session.locale };
    if (name === "tz") return { name, value: Intl.DateTimeFormat().resolvedOptions().timeZone };
    return undefined;
  },
  getAll: () => [],
  set: (name: string, value: string) => {
    if (name === "locale" && (value === "de" || value === "en")) session.locale = value;
  },
});
export const headers = async () => new Headers({ "accept-language": navigator.language });
