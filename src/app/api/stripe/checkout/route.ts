import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { ApiError, json, readJson, requireConsent, respond } from "@/lib/api";
import { openCheckout } from "@/lib/billing/checkout";
import { billingEnabled } from "@/lib/billing/enabled";
import { CREDIT_PACKS } from "@/lib/credit-packs";
import { limitRate } from "@/lib/rate-limit";
import { callsEnabled } from "@/lib/voice/provider";

const input = z.object({
  credits: z.number().refine((n) => CREDIT_PACKS.some((pack) => pack.credits === n)),
  /** "I want to use the credits right away and know what that means for withdrawing." */
  startNow: z.literal(true),
});

/** Opens Stripe's payment page for one pack. The price comes from here, never from the browser. */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireConsent();
    if (!billingEnabled() || !callsEnabled()) throw new ApiError("billingOff", 503);
    const { credits } = await readJson(request, input);
    await limitRate("checkout", user.id, request);
    const [locale, t] = await Promise.all([getLocale(), getTranslations("credits")]);
    return json({ url: await openCheckout({ user, credits, locale: locale === "en" ? "en" : "de", title: t("product", { count: credits }) }) });
  });
}
