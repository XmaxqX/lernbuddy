import { after } from "next/server";
import type Stripe from "stripe";

import { json, respond } from "@/lib/api";
import { sendReceipt } from "@/lib/billing/receipt";
import { billingEnabled } from "@/lib/billing/enabled";
import { stripe } from "@/lib/billing/stripe";
import { handleStripeEvent } from "@/lib/billing/webhook";
import { requireEnv } from "@/lib/env";
import { log } from "@/lib/log";

export const maxDuration = 60;

/**
 * Stripe reports payments here. Events: checkout.session.completed,
 * checkout.session.async_payment_succeeded, checkout.session.async_payment_failed,
 * checkout.session.expired, charge.refunded.
 */
export async function POST(request: Request) {
  return respond(async () => {
    const body = await request.text();
    if (!billingEnabled()) return json({ error: "billingOff" }, { status: 503 });
    let event: Stripe.Event;
    try {
      event = await stripe().webhooks.constructEventAsync(body, request.headers.get("stripe-signature") ?? "", requireEnv("STRIPE_WEBHOOK_SECRET"));
    } catch {
      log.warn("billing.webhook_rejected");
      return json({ error: "invalid" }, { status: 400 });
    }
    const order = await handleStripeEvent(event);
    // The credits are there. An e-mail that doesn't go out is no reason for Stripe to try again.
    if (order) after(() => sendReceipt(order));
    return json({ received: true });
  });
}
