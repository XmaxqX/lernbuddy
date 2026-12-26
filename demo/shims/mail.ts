import type * as real from "../../src/lib/mail";

/** The demo has no mail server. */
export const mailEnabled: typeof real.mailEnabled = () => false;
export const sendMail: typeof real.sendMail = async () => false;
