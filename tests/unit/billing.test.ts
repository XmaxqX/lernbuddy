import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkoutParams } from "@/lib/billing/checkout";
import { receipt } from "@/lib/billing/receipt";
import { creditsToReturn, handleStripeEvent } from "@/lib/billing/webhook";
import { CREDIT_PACKS, findPack } from "@/lib/credit-packs";

const ORDER = "0b7f7c1e-3f0a-4b57-9a53-6d2f1c1f0001";

interface Row {
  [column: string]: unknown;
}
/** The tables billing works with, and the ledger as a list. */
const store = vi.hoisted(() => ({
  purchases: [] as Row[],
  billing_customers: [] as Row[],
  withdrawals: [] as Row[],
  ledger: new Map<string, number>(),
  failNextUpdate: false,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: "purchases" | "billing_customers" | "withdrawals") => {
      const filters: [string, unknown][] = [];
      let change: Row | null = null;
      const matching = () => store[table].filter((row) => filters.every(([column, value]) => row[column] === value));
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          filters.push([column, value]);
          return query;
        },
        is: (column: string, value: unknown) => query.eq(column, value),
        update: (values: Row) => {
          change = values;
          return query;
        },
        upsert: async (row: Row) => {
          store[table] = [...store[table].filter((other) => other.user_id !== row.user_id), row];
          return { error: null };
        },
        maybeSingle: async () => ({ data: matching()[0] ?? null, error: null }),
        then: (resolve: (result: { error: { message: string } | null }) => void) => {
          if (store.failNextUpdate) {
            store.failNextUpdate = false;
            return resolve({ error: { message: "database gone" } });
          }
          for (const row of matching()) Object.assign(row, change);
          resolve({ error: null });
        },
      };
      return query;
    },
  }),
}));
vi.mock("@/lib/credits", () => ({
  addCredits: async ({ amount, idempotencyKey }: { amount: number; idempotencyKey: string }) => {
    if (!store.ledger.has(idempotencyKey)) store.ledger.set(idempotencyKey, amount);
    return 0;
  },
  getBalanceOf: async () => [...store.ledger.values()].reduce((sum, delta) => sum + delta, 0),
}));

const balance = () => [...store.ledger.values()].reduce((sum, delta) => sum + delta, 0);
const event = (type: string, object: object, id = `evt_${type}`) => ({ id, type, data: { object } }) as never;
const session = (extra: object = {}) => ({
  id: "cs_1",
  metadata: { purchase_id: ORDER },
  payment_status: "paid",
  currency: "eur",
  amount_total: 1999,
  customer: "cus_1",
  payment_intent: "pi_1",
  ...extra,
});

beforeEach(() => {
  store.purchases = [
    { id: ORDER, user_id: "u1", order_number: "LB-1", credits: 5, amount_cents: 1999, currency: "eur", status: "open", refunded_credits: 0 },
  ];
  store.billing_customers = [];
  store.withdrawals = [];
  store.ledger = new Map();
  store.failNextUpdate = false;
  for (const level of ["log", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation(() => {});
});

describe("prices", () => {
  it("are the agreed ones, and a bigger pack is never worse", () => {
    expect(CREDIT_PACKS.map(({ credits, cents }) => [credits, cents])).toEqual([[1, 499], [5, 1999], [10, 3499]]);
    const each = CREDIT_PACKS.map(({ credits, cents }) => cents / credits);
    expect(each).toEqual([...each].sort((a, b) => b - a));
    expect(findPack(3)).toBeUndefined();
  });

  it("go to Stripe as final euro prices with an invoice and our order number", () => {
    const input = {
      order: { id: ORDER, order_number: "LB-1" },
      pack: { credits: 5, cents: 1999 },
      user: { id: "u1", email: "mia@example.at" },
      locale: "de" as const,
      title: "5 Credits für Lernbuddy",
      automaticTax: false,
    };
    const params = checkoutParams(input);
    expect(params).toMatchObject({
      mode: "payment",
      locale: "de",
      line_items: [{ quantity: 1, price_data: { currency: "eur", unit_amount: 1999, tax_behavior: "inclusive" } }],
      invoice_creation: { enabled: true },
      adaptive_pricing: { enabled: false },
      customer_email: "mia@example.at",
      metadata: { purchase_id: ORDER },
      payment_intent_data: { metadata: { purchase_id: ORDER } },
      success_url: "http://localhost:3000/credits?order=LB-1",
    });
    expect(checkoutParams({ ...input, customerId: "cus_1", automaticTax: true })).toMatchObject({
      customer: "cus_1",
      customer_update: { address: "auto" },
      automatic_tax: { enabled: true },
    });
    expect(checkoutParams({ ...input, customerId: "cus_1" })).not.toHaveProperty("customer_email");
  });
});

describe("Stripe's messages", () => {
  it("add the credits once, however often they arrive", async () => {
    const paid = event("checkout.session.completed", session());
    expect(await handleStripeEvent(paid)).toMatchObject({ order_number: "LB-1" });
    expect(await handleStripeEvent(paid)).toBeNull(); // no second receipt
    await handleStripeEvent(event("checkout.session.async_payment_succeeded", session()));
    expect(store.ledger).toEqual(new Map([["evt_checkout.session.completed", 5]]));
    expect(store.purchases[0]).toMatchObject({ status: "paid", stripe_payment_intent_id: "pi_1" });
    expect(store.billing_customers).toEqual([{ user_id: "u1", stripe_customer_id: "cus_1" }]);
  });

  it("don't lose or double credits when we stumble halfway", async () => {
    const paid = event("checkout.session.completed", session());
    store.failNextUpdate = true;
    await expect(handleStripeEvent(paid)).rejects.toThrow("database gone"); // Stripe will try again
    expect(await handleStripeEvent(paid)).not.toBeNull();
    expect(balance()).toBe(5);
  });

  it("wait for the money of a bank transfer", async () => {
    await handleStripeEvent(event("checkout.session.completed", session({ payment_status: "unpaid" })));
    expect(balance()).toBe(0);
    await handleStripeEvent(event("checkout.session.async_payment_succeeded", session()));
    expect(balance()).toBe(5);
  });

  it("give nothing for a wrong amount, an unknown order or another shop", async () => {
    await handleStripeEvent(event("checkout.session.completed", session({ amount_total: 499 })));
    await handleStripeEvent(event("checkout.session.completed", session({ currency: "usd" }), "evt_2"));
    await handleStripeEvent(event("checkout.session.completed", session({ metadata: { purchase_id: "made-up" } }), "evt_3"));
    await handleStripeEvent(event("checkout.session.completed", session({ metadata: {} }), "evt_4"));
    expect(balance()).toBe(0);
    expect(store.purchases[0].status).toBe("open");
  });

  it("close orders that came to nothing", async () => {
    await handleStripeEvent(event("checkout.session.expired", session()));
    expect(store.purchases[0].status).toBe("expired");
  });

  it("take credits back with the money, step by step", async () => {
    await handleStripeEvent(event("checkout.session.completed", session()));
    const refund = (refunded: number, id: string) => event("charge.refunded", { payment_intent: "pi_1", amount: 1999, amount_refunded: refunded }, id);
    await handleStripeEvent(refund(800, "evt_r1"));
    expect(balance()).toBe(3);
    expect(store.purchases[0]).toMatchObject({ status: "partly_refunded", refunded_credits: 2 });
    await handleStripeEvent(refund(800, "evt_r1"));
    expect(balance()).toBe(3);
    await handleStripeEvent(refund(1999, "evt_r2"));
    expect(balance()).toBe(0);
    expect(store.purchases[0]).toMatchObject({ status: "refunded", refunded_credits: 5 });
  });

  it("settle the withdrawal the refund was for, and no other", async () => {
    await handleStripeEvent(event("checkout.session.completed", session()));
    store.withdrawals = [
      { id: "w1", purchase_id: ORDER, handled_at: null },
      { id: "w2", purchase_id: "another order", handled_at: null },
    ];
    await handleStripeEvent(event("charge.refunded", { payment_intent: "pi_1", amount: 1999, amount_refunded: 1999 }, "evt_r9"));
    expect(store.withdrawals.map(({ handled_at }) => handled_at !== null)).toEqual([true, false]);
  });

  it("never push the balance below zero", async () => {
    await handleStripeEvent(event("checkout.session.completed", session()));
    store.ledger.set("used", -4);
    await handleStripeEvent(event("charge.refunded", { payment_intent: "pi_1", amount: 1999, amount_refunded: 1999 }));
    expect(balance()).toBe(0);
  });

  it.each([
    [5, 1999, 1199, 3], // 3 of 5 credits, rounded to the cent
    [10, 3499, 3499, 10],
    [5, 1999, 1000, 2], // half a credit stays with the student
    [1, 499, 200, 0],
  ])("%i credits for %i cents, %i refunded: %i go back", (credits, paid, refunded, expected) => {
    expect(creditsToReturn(credits, paid, refunded)).toBe(expected);
  });
});

describe("the receipt", () => {
  const order = { order_number: "LB-1A2B3C4D", credits: 5, amount_cents: 1999, paid_at: "2026-12-26T12:30:00Z", early_start_at: "2026-12-26T12:28:00Z" };

  it("has everything a contract confirmation needs, in both languages", () => {
    const german = receipt(order, "de", "Mia");
    expect(german.subject).toBe("Deine Bestellung LB-1A2B3C4D: 5 Credits für Lernbuddy");
    for (const part of ["Hallo Mia", "19,99", "26. Dezember 2026", "13:30", "bis 60 Minuten", "sofort nutzen", "WIDERRUFSBELEHRUNG", "MUSTER-WIDERRUFSFORMULAR", "/widerruf", "/agb"]) {
      expect(german.text).toContain(part);
    }
    const english = receipt({ ...order, credits: 1, amount_cents: 499 }, "en", null);
    expect(english.subject).toContain("1 credit for");
    for (const part of ["Hi,", "€4.99", "Your credit is", "INSTRUCTIONS ON WITHDRAWAL", "MODEL WITHDRAWAL FORM"]) expect(english.text).toContain(part);
    expect(`${german.text}${english.text}`).not.toMatch(/undefined|null|\{/);
  });
});
