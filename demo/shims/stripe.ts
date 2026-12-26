import type * as real from "../../src/lib/billing/stripe";

/** Keeps Stripe's library out of the visitor's browser. */
export const stripe: typeof real.stripe = () => {
  throw new Error("There is no Stripe in the demo.");
};
