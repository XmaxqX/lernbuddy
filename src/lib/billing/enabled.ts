import "server-only";

import { serverEnv } from "../env";
import { publicEnv } from "../public-env";

// Apart from ./stripe, because every page asks this and none of them needs Stripe's library for it.

/** Buying is possible once both keys are set. Without the webhook secret, nobody would get what they paid for. */
export function billingEnabled(): boolean {
  const env = serverEnv();
  return env.STRIPE_SECRET_KEY !== undefined && env.STRIPE_WEBHOOK_SECRET !== undefined;
}

/** The "buy" buttons add credits for free. For development and the demo, never on a real address. */
export function stubPurchases(): boolean {
  return serverEnv().CREDITS_STUB_PURCHASES && !billingEnabled() && !publicEnv.appUrl.startsWith("https://");
}
