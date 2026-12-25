import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";

import { isLocale, LOCALE_COOKIE, negotiateLocale, safeTimeZone, TIME_ZONE_COOKIE } from "./config";
import { getFormats } from "./formats";
import { getMessages } from "./messages";

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const chosen = cookieStore.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(chosen) ? chosen : negotiateLocale((await headers()).get("accept-language"));

  return {
    locale,
    timeZone: safeTimeZone(cookieStore.get(TIME_ZONE_COOKIE)?.value),
    now: new Date(),
    messages: getMessages(locale),
    formats: getFormats(locale),
  };
});
