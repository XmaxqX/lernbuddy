import type { Locale as AppLocale } from "./config";
import type { AppFormats } from "./formats";
import type { Messages as AppMessages } from "./messages";

declare module "next-intl" {
  interface AppConfig {
    Locale: AppLocale;
    Messages: AppMessages;
    Formats: AppFormats;
  }
}
