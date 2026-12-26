import "server-only";

import type Stripe from "stripe";

import { findPack } from "../credit-packs";
import { serverEnv } from "../env";
import { log } from "../log";
import { publicEnv } from "../public-env";
import { createAdminClient } from "../supabase/admin";
import { stripe } from "./stripe";

interface CheckoutInput {
  user: { id: string; email: string | null };
  credits: number;
  locale: "de" | "en";
  /** Name of the product on Stripe's page and on the invoice. */
  title: string;
}

/** Notes down the order and opens Stripe's payment page for it. Returns the address of that page. */
export async function openCheckout({ user, credits, locale, title }: CheckoutInput): Promise<string> {
  const pack = findPack(credits);
  if (!pack) throw new Error(`no pack with ${credits} credits`);

  const admin = createAdminClient();
  const [{ data: order, error }, { data: customer }] = await Promise.all([
    admin.from("purchases").insert({ user_id: user.id, credits: pack.credits, amount_cents: pack.cents }).select("id, order_number").single(),
    admin.from("billing_customers").select("stripe_customer_id").eq("user_id", user.id).maybeSingle(),
  ]);
  if (error) throw new Error(error.message);

  const session = await stripe().checkout.sessions.create(
    checkoutParams({ order, pack, user, locale, title, customerId: customer?.stripe_customer_id, automaticTax: serverEnv().STRIPE_AUTOMATIC_TAX }),
    { idempotencyKey: `checkout:${order.id}` },
  );
  if (!session.url) throw new Error("Stripe returned no address for the checkout");
  const { error: updateError } = await admin.from("purchases").update({ stripe_session_id: session.id }).eq("id", order.id);
  if (updateError) throw new Error(updateError.message);
  log.info("billing.checkout_opened", { userId: user.id, orderNumber: order.order_number, credits: pack.credits });
  return session.url;
}

export function checkoutParams(input: {
  order: { id: string; order_number: string };
  pack: { credits: number; cents: number };
  user: { id: string; email: string | null };
  locale: "de" | "en";
  title: string;
  customerId?: string;
  automaticTax: boolean;
}): Stripe.Checkout.SessionCreateParams {
  const { order, pack, user, locale, title, customerId, automaticTax } = input;
  const metadata = { purchase_id: order.id, order_number: order.order_number };
  return {
    mode: "payment",
    locale,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "eur",
          unit_amount: pack.cents,
          // The price on our page is what people pay, with or without VAT in it.
          tax_behavior: "inclusive",
          product_data: { name: title, description: order.order_number, tax_code: "txcd_10105001" }, // AI as a service, personal use
        },
      },
    ],
    automatic_tax: { enabled: automaticTax },
    // Charge the euros we show, not a converted amount.
    adaptive_pricing: { enabled: false },
    invoice_creation: { enabled: true, invoice_data: { metadata } },
    ...(customerId
      ? { customer: customerId, ...(automaticTax ? { customer_update: { address: "auto" } } : {}) }
      : { customer_creation: "always", ...(user.email ? { customer_email: user.email } : {}) }),
    client_reference_id: order.id,
    metadata,
    payment_intent_data: { metadata },
    success_url: `${publicEnv.appUrl}/credits?order=${order.order_number}`,
    cancel_url: `${publicEnv.appUrl}/credits`,
    expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
  };
}

/** Stripe's own page with invoices and saved payment details. Null if there was never a purchase. */
export async function openPortal(userId: string, locale: "de" | "en"): Promise<string | null> {
  const { data } = await createAdminClient().from("billing_customers").select("stripe_customer_id").eq("user_id", userId).maybeSingle();
  if (!data) return null;
  const session = await stripe().billingPortal.sessions.create({ customer: data.stripe_customer_id, locale, return_url: `${publicEnv.appUrl}/credits` });
  return session.url;
}

/** Part of deleting an account. Stripe keeps the payments themselves, because the law wants that for seven years. */
export async function deleteStripeCustomer(userId: string): Promise<void> {
  const { data } = await createAdminClient().from("billing_customers").select("stripe_customer_id").eq("user_id", userId).maybeSingle();
  if (!data) return;
  await stripe()
    .customers.del(data.stripe_customer_id)
    .catch((error: unknown) => log.error("billing.customer_not_deleted", { userId, customer: data.stripe_customer_id, error }));
}
