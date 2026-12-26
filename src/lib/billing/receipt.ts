import "server-only";

import { log } from "../log";
import { asPlainText, operatorLine, withdrawalForm, withdrawalInstructions } from "../legal/withdrawal";
import { sendMail } from "../mail";
import { publicEnv } from "../public-env";
import { createAdminClient } from "../supabase/admin";
import type { Database } from "../supabase/database.types";

type Purchase = Database["public"]["Tables"]["purchases"]["Row"];

/** Confirms the contract by e-mail, with everything the law wants people to be able to keep (§ 7 FAGG). */
export async function sendReceipt(order: Purchase): Promise<void> {
  const admin = createAdminClient();
  const [{ data: account, error }, { data: profile }] = await Promise.all([
    admin.auth.admin.getUserById(order.user_id),
    admin.from("profiles").select("display_name, ui_language").eq("id", order.user_id).maybeSingle(),
  ]);
  const email = account.user?.email;
  if (error || !email) return log.error("billing.receipt_failed", { orderNumber: order.order_number, error: error ?? new Error("no address") });
  const locale = profile?.ui_language === "en" ? "en" : "de";
  await sendMail({ to: email, replyTo: publicEnv.contactEmail || undefined, ...receipt(order, locale, profile?.display_name ?? null) });
}

export function receipt(
  order: Pick<Purchase, "order_number" | "credits" | "amount_cents" | "paid_at" | "early_start_at">,
  locale: "de" | "en",
  name: string | null,
): { subject: string; text: string } {
  const price = new Intl.NumberFormat(locale === "de" ? "de-DE" : "en-IE", { style: "currency", currency: "EUR" }).format(order.amount_cents / 100);
  const when = (date: string) =>
    new Intl.DateTimeFormat(locale === "de" ? "de-AT" : "en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Vienna" }).format(new Date(date));
  const paidAt = when(order.paid_at ?? new Date().toISOString());
  const form = withdrawalForm(locale);
  const legal = [asPlainText(withdrawalInstructions(locale)), form.title.toUpperCase(), form.hint, form.lines.join("\n")].join("\n\n");

  if (locale === "en") {
    const what = `${order.credits} ${order.credits === 1 ? "credit" : "credits"}`;
    return {
      subject: `Your order ${order.order_number}: ${what} for Lernbuddy`,
      text: `Hi${name ? ` ${name}` : ""},

thank you for your order! ${order.credits === 1 ? "Your credit is" : `Your ${what} are`} on your account: ${publicEnv.appUrl}/call

Order number: ${order.order_number}
Ordered and paid: ${paidAt}
Product: ${what} for Lernbuddy. One credit is one call with the AI tutor of up to 60 minutes. Credits don't expire.
Total price: ${price}
Seller: ${operatorLine()}

You asked us on ${when(order.early_start_at)} to let you use the credits right away, before the withdrawal period ends. If you withdraw later, you pay for the calls you have already made. Once all credits are used, you can no longer withdraw.

Terms: ${publicEnv.appUrl}/agb

${legal}
`,
    };
  }
  const what = `${order.credits} ${order.credits === 1 ? "Credit" : "Credits"}`;
  return {
    subject: `Deine Bestellung ${order.order_number}: ${what} für Lernbuddy`,
    text: `Hallo${name ? ` ${name}` : ""},

danke für deine Bestellung! ${order.credits === 1 ? "Dein Credit ist" : `Deine ${what} sind`} auf deinem Konto: ${publicEnv.appUrl}/call

Bestellnummer: ${order.order_number}
Bestellt und bezahlt: ${paidAt}
Produkt: ${what} für Lernbuddy. Ein Credit ist ein Anruf mit dem KI-Tutor bis 60 Minuten. Credits verfallen nicht.
Gesamtpreis: ${price}
Verkäufer: ${operatorLine()}

Du hast am ${when(order.early_start_at)} verlangt, dass du die Credits sofort nutzen kannst, also schon vor dem Ende der Rücktrittsfrist. Trittst du danach zurück, bezahlst du die Anrufe, die du schon gemacht hast. Sind alle Credits verbraucht, kannst du nicht mehr zurücktreten.

AGB: ${publicEnv.appUrl}/agb

${legal}
`,
  };
}
