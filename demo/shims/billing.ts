import type * as real from "../../src/lib/billing/enabled";

/** Nothing is for sale in the demo. The buttons add credits for free. */
export const billingEnabled: typeof real.billingEnabled = () => false;
export const stubPurchases: typeof real.stubPurchases = () => true;
