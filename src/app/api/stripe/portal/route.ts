import { getLocale } from "next-intl/server";

import { ApiError, json, requireApiUser, respond } from "@/lib/api";
import { openPortal } from "@/lib/billing/checkout";
import { billingEnabled } from "@/lib/billing/enabled";
import { limitRate } from "@/lib/rate-limit";

/** Stripe's page with the student's invoices and payment details. */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireApiUser();
    if (!billingEnabled()) throw new ApiError("billingOff", 503);
    await limitRate("checkout", user.id, request);
    const url = await openPortal(user.id, (await getLocale()) === "en" ? "en" : "de");
    if (!url) throw new ApiError("notFound", 404);
    return json({ url });
  });
}
