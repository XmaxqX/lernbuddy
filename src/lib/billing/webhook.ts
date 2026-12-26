import "server-only";

import type Stripe from "stripe";
import { z } from "zod";

import { addCredits, getBalanceOf } from "../credits";
import { log } from "../log";
import { createAdminClient } from "../supabase/admin";
import type { Database } from "../supabase/database.types";

type Purchase = Database["public"]["Tables"]["purchases"]["Row"];

/** What the endpoint in the Stripe dashboard has to send. */
export const STRIPE_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
  "charge.refunded",
] as const satisfies Stripe.Event.Type[];

/**
 * What Stripe tells us, already checked for its signature. Every event can come
 * twice and in any order. Throwing makes Stripe try again later.
 * Returns the order if somebody has just paid for it.
 */
export async function handleStripeEvent(event: Stripe.Event): Promise<Purchase | null> {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      return paid(event.id, event.data.object);
    case "checkout.session.async_payment_failed":
      await close(event.data.object, "failed");
      return null;
    case "checkout.session.expired":
      await close(event.data.object, "expired");
      return null;
    case "charge.refunded":
      await refunded(event.id, event.data.object);
      return null;
    default:
      return null;
  }
}

async function paid(eventId: string, session: Stripe.Checkout.Session): Promise<Purchase | null> {
  // Bank transfers and direct debits: ordered, but the money comes later, with an event of its own.
  if (session.payment_status !== "paid") return null;
  const order = await findOrder(session);
  if (!order) return null;
  if (order.status !== "open" && order.status !== "failed" && order.status !== "expired") return null;
  if (session.currency !== order.currency || (session.amount_total ?? 0) < order.amount_cents) {
    log.error("billing.wrong_amount", { orderNumber: order.order_number, amount: session.amount_total, currency: session.currency });
    return null;
  }

  // First the credits. If anything after this fails, Stripe sends the same event again, and the key keeps it from counting twice.
  await addCredits({ userId: order.user_id, amount: order.credits, reason: "purchase", idempotencyKey: eventId, note: order.order_number });

  const admin = createAdminClient();
  const customer = idOf(session.customer);
  if (customer) {
    const { error } = await admin.from("billing_customers").upsert({ user_id: order.user_id, stripe_customer_id: customer }, { onConflict: "user_id" });
    if (error) throw new Error(error.message);
  }
  const { error } = await admin
    .from("purchases")
    .update({ status: "paid", paid_at: new Date().toISOString(), stripe_payment_intent_id: idOf(session.payment_intent) })
    .eq("id", order.id);
  if (error) throw new Error(error.message);
  log.info("billing.paid", { userId: order.user_id, orderNumber: order.order_number, credits: order.credits });
  return order;
}

async function close(session: Stripe.Checkout.Session, status: "failed" | "expired"): Promise<void> {
  const order = await findOrder(session);
  if (order?.status !== "open") return;
  const { error } = await createAdminClient().from("purchases").update({ status }).eq("id", order.id);
  if (error) throw new Error(error.message);
}

/** Money goes back, so the credits that were bought with it do, too. As far as they are still there. */
async function refunded(eventId: string, charge: Stripe.Charge): Promise<void> {
  const paymentIntent = idOf(charge.payment_intent);
  if (!paymentIntent) return;
  const admin = createAdminClient();
  const { data: order, error } = await admin.from("purchases").select("*").eq("stripe_payment_intent_id", paymentIntent).maybeSingle();
  if (error) throw new Error(error.message);
  if (!order) return; // a payment for something else

  const total = creditsToReturn(order.credits, charge.amount, charge.amount_refunded);
  const due = total - order.refunded_credits;
  const taken = Math.min(due, await getBalanceOf(order.user_id));
  if (taken > 0) {
    await addCredits({ userId: order.user_id, amount: -taken, reason: "grant", idempotencyKey: eventId, note: `Refund ${order.order_number}` });
  }
  if (taken < due) log.warn("billing.refunded_used_credits", { userId: order.user_id, orderNumber: order.order_number, missing: due - taken });
  const { error: updateError } = await admin
    .from("purchases")
    .update({ refunded_credits: Math.max(total, order.refunded_credits), status: charge.amount_refunded >= charge.amount ? "refunded" : "partly_refunded" })
    .eq("id", order.id);
  if (updateError) throw new Error(updateError.message);
  // If this was because of a withdrawal, it is dealt with.
  await admin.from("withdrawals").update({ handled_at: new Date().toISOString() }).eq("purchase_id", order.id).is("handled_at", null);
  log.info("billing.refunded", { userId: order.user_id, orderNumber: order.order_number, credits: taken });
}

/** The share of the credits that was paid back. Half a credit stays with the student, a lost cent makes no difference. */
export function creditsToReturn(credits: number, paidCents: number, refundedCents: number): number {
  return paidCents > 0 ? Math.min(credits, Math.floor((credits * refundedCents) / paidCents + 0.1)) : 0;
}

async function findOrder(session: Stripe.Checkout.Session): Promise<Purchase | null> {
  const id = z.uuid().safeParse(session.metadata?.purchase_id).data;
  if (!id) return null; // something else on the same Stripe account
  const { data, error } = await createAdminClient().from("purchases").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) log.error("billing.unknown_order", { purchaseId: id, session: session.id });
  return data;
}

const idOf = (reference: string | { id: string } | null | undefined) => (typeof reference === "string" ? reference : (reference?.id ?? null));
