import "server-only";

import { createTransport, type Transporter } from "nodemailer";

import { requireEnv, serverEnv } from "./env";
import { log } from "./log";

/** Our own e-mails: receipts and confirmations. Sign-in codes come from Supabase. */
export const mailEnabled = () => serverEnv().SMTP_URL !== undefined && serverEnv().MAIL_FROM !== undefined;

interface Mail {
  to: string;
  subject: string;
  /** Plain text. It arrives everywhere, and everybody can keep it. */
  text: string;
  replyTo?: string;
}

let transport: Transporter | undefined;

/** True if the mail server took it. */
export async function sendMail({ to, subject, text, replyTo }: Mail): Promise<boolean> {
  if (!mailEnabled()) {
    log.warn("mail.off", { subject });
    return false;
  }
  try {
    transport ??= createTransport(requireEnv("SMTP_URL"));
    await transport.sendMail({ from: requireEnv("MAIL_FROM"), to, subject: subject.replace(/\s+/g, " "), text, replyTo });
    return true;
  } catch (error) {
    log.error("mail.failed", { error });
    return false;
  }
}
