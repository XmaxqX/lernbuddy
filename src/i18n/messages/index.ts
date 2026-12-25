import type { Locale } from "../config";
import { admin } from "./admin";
import { auth } from "./auth";
import { call } from "./call";
import { chat } from "./chat";
import { common } from "./common";
import { credits } from "./credits";
import { errors } from "./errors";
import { landing } from "./landing";
import { library } from "./library";
import { modes } from "./modes";
import { nav } from "./nav";
import { privacy } from "./privacy";

export const namespaces = { admin, auth, call, chat, common, credits, errors, landing, library, modes, nav, privacy };

export type Namespace = keyof typeof namespaces;
export type Messages = { [N in Namespace]: (typeof namespaces)[N]["de"] };

export function getMessages(locale: Locale): Messages {
  return Object.fromEntries(
    Object.entries(namespaces).map(([name, languages]) => [name, languages[locale]]),
  ) as Messages;
}
