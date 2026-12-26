import type * as real from "../../src/lib/billing/stripe";

/** Nothing is for sale in the demo. The buttons add credits for free. */
export const billingEnabled: typeof real.billingEnabled = () => false;
export const stubPurchases: typeof real.stubPurchases = () => true;
export const stripe: typeof real.stripe = () => {
  throw new Error("There is no Stripe in the demo.");
};
