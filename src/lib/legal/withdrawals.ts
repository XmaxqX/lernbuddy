import "server-only";

import { z } from "zod";

import { getBalanceOf } from "../credits";
import { serverEnv } from "../env";
import { log } from "../log";
import { sendMail } from "../mail";
import { publicEnv } from "../public-env";
import { createAdminClient } from "../supabase/admin";
import type { LegalLocale } from "./text";
import { operatorLine } from "./withdrawal";

/** One short line without links: what is written here goes out by e-mail in our name. */
const line = (max: number) =>
  z
    .string()
    .transform((text) => text.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1).max(max))
    .refine((text) => !/:\/\/|www\./i.test(text));

export const withdrawalInput = z.object({
  name: line(100),
  orderNumber: line(40),
  /** Null stands for the whole order. */
  credits: z.number().int().min(1).max(1000).nullable(),
  email: z.string().trim().pipe(z.email().max(254)),
});
export type Withdrawal = z.output<typeof withdrawalInput>;

/**
 * Takes a withdrawal and confirms it at once, with content, date and time
 * (§ 13a FAGG, § 356a BGB). Says nothing about whether it is still in time:
 * that is for a person to check, in /admin.
 */
export async function takeWithdrawal(withdrawal: Withdrawal, locale: LegalLocale): Promise<{ receivedAt: string; mailed: boolean }> {
  const admin = createAdminClient();
  const { name, email, orderNumber, credits } = withdrawal;
  const { data: order } = await admin.from("purchases").select("id").eq("order_number", asOrderNumber(orderNumber)).maybeSingle();
  const { data: row, error } = await admin
    .from("withdrawals")
    .insert({ name, email, order_number: orderNumber, credits, purchase_id: order?.id })
    .select("id, created_at")
    .single();
  if (error) throw new Error(error.message);

  const [mailed] = await Promise.all([
    sendMail({ to: email, replyTo: publicEnv.contactEmail || undefined, ...acknowledgement(withdrawal, row.created_at, locale) }),
    publicEnv.contactEmail ? sendMail({ to: publicEnv.contactEmail, replyTo: email, ...notice(withdrawal, row.created_at, order !== null) }) : null,
  ]);
  if (mailed) await admin.from("withdrawals").update({ confirmed_at: new Date().toISOString() }).eq("id", row.id);
  log.info("withdrawal.received", { withdrawalId: row.id, knownOrder: order !== null, mailed });
  return { receivedAt: row.created_at, mailed };
}

/** " lb 1a2b3c4d" -> "LB-1A2B3C4D" */
export function asOrderNumber(text: string): string {
  return text.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(?:LB)?(?=[0-9A-F]{8}$)/, "LB-");
}

const when = (date: string | number, locale: LegalLocale) =>
  new Intl.DateTimeFormat(locale === "de" ? "de-AT" : "en-GB", { dateStyle: "long", timeStyle: "medium", timeZone: "Europe/Vienna" }).format(new Date(date));

/** The receipt people can keep. */
export function acknowledgement({ name, email, orderNumber, credits }: Withdrawal, receivedAt: string, locale: LegalLocale) {
  if (locale === "en") {
    return {
      subject: `We have received your withdrawal (${orderNumber})`,
      text: `Hello ${name},

we received your withdrawal on ${when(receivedAt, locale)} (Vienna time).

What you sent us:
Withdrawal from the contract about ${credits === null ? `the whole order ${orderNumber}` : `${credits} ${credits === 1 ? "credit" : "credits"} from the order ${orderNumber}`}
Name: ${name}
E-mail address for this acknowledgement: ${email}

This e-mail only confirms that we received it. We check it next. If it was in time, the money arrives no later than 14 days after we received it, the same way you paid. We deduct a share for calls you have already made with the credits.

This wasn't you? Then please reply to this e-mail.

${operatorLine()}
`,
    };
  }
  return {
    subject: `Dein Widerruf ist eingegangen (${orderNumber})`,
    text: `Hallo ${name},

wir haben deinen Widerruf am ${when(receivedAt, locale)} (Wiener Zeit) erhalten.

Das hast du uns geschickt:
Widerruf des Vertrags über ${credits === null ? `die ganze Bestellung ${orderNumber}` : `${credits} ${credits === 1 ? "Credit" : "Credits"} aus der Bestellung ${orderNumber}`}
Name: ${name}
E-Mail-Adresse für diese Bestätigung: ${email}

Diese E-Mail bestätigt nur, dass er bei uns angekommen ist. Als Nächstes prüfen wir ihn. War er rechtzeitig, kommt das Geld spätestens 14 Tage nach dem Eingang zurück, auf dem Weg, auf dem du bezahlt hast. Anrufe, die du mit den Credits schon gemacht hast, ziehen wir anteilig ab.

Das warst nicht du? Dann antworte bitte auf diese E-Mail.

${operatorLine()}
`,
  };
}

/** Tells whoever runs the app that there is something to do. */
function notice({ name, email, orderNumber, credits }: Withdrawal, receivedAt: string, known: boolean) {
  const deadline = when(Date.parse(receivedAt) + 14 * 86_400_000, "de").split(" um ")[0];
  return {
    subject: `Widerruf: ${orderNumber}`,
    text: `${name} (${email}) hat am ${when(receivedAt, "de")} widerrufen: ${credits === null ? "die ganze Bestellung" : `${credits} Credits aus der Bestellung`} ${orderNumber}.
${known ? "" : "\nAchtung: Diese Bestellnummer gibt es nicht. Frag nach oder such in Stripe nach der E-Mail-Adresse.\n"}
Zu tun bis spätestens ${deadline}: prüfen und den Betrag in Stripe erstatten. Wie viel es ist, steht unter ${publicEnv.appUrl}/admin
`,
  };
}

export interface OpenWithdrawal {
  id: string;
  name: string;
  email: string;
  orderNumber: string;
  credits: number | null;
  receivedAt: string;
  mailed: boolean;
  order: { credits: number; cents: number; paidAt: string | null; paymentUrl: string | null; refund: { credits: number; cents: number } } | null;
}

/** For /admin, oldest first. */
export async function openWithdrawals(): Promise<OpenWithdrawal[]> {
  const { data, error } = await createAdminClient()
    .from("withdrawals")
    .select("*, purchases(user_id, credits, amount_cents, refunded_credits, paid_at, stripe_payment_intent_id)")
    .is("handled_at", null)
    .order("created_at")
    .limit(100);
  if (error) throw new Error(error.message);
  const dashboard = `https://dashboard.stripe.com/${serverEnv().STRIPE_SECRET_KEY?.includes("_test_") ? "test/" : ""}payments/`;
  return Promise.all(
    data.map(async ({ purchases: order, ...row }) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      orderNumber: row.order_number,
      credits: row.credits,
      receivedAt: row.created_at,
      mailed: row.confirmed_at !== null,
      order: order && {
        credits: order.credits,
        cents: order.amount_cents,
        paidAt: order.paid_at,
        paymentUrl: order.stripe_payment_intent_id && `${dashboard}${order.stripe_payment_intent_id}`,
        refund: refundFor({ order: { credits: order.credits, cents: order.amount_cents, refunded: order.refunded_credits }, wanted: row.credits, balance: await getBalanceOf(order.user_id) }),
      },
    })),
  );
}

/** Used credits are paid for, unused ones go back at the price they were bought for. */
export function refundFor({ order, wanted, balance }: { order: { credits: number; cents: number; refunded: number }; wanted: number | null; balance: number }) {
  const credits = Math.max(0, Math.min(wanted ?? order.credits, order.credits - order.refunded, balance));
  return { credits, cents: Math.round((order.cents * credits) / order.credits) };
}

export async function markHandled(id: string): Promise<void> {
  const { error } = await createAdminClient().from("withdrawals").update({ handled_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
}

/** Claims from a contract lapse after three years (§ 1489 ABGB), and so does the reason to keep these. */
export async function forgetOldWithdrawals(): Promise<void> {
  const { error } = await createAdminClient()
    .from("withdrawals")
    .delete()
    .lt("created_at", new Date(Date.now() - 3 * 365.25 * 86_400_000).toISOString());
  if (error) log.warn("withdrawal.cleanup_failed", { error: new Error(error.message) });
}
