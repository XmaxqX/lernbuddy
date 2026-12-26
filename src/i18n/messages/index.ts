import type { Locale } from "../config";
import { admin } from "./admin";
import { auth } from "./auth";
import { call } from "./call";
import { chat } from "./chat";
import { coach } from "./coach";
import { common } from "./common";
import { credits } from "./credits";
import { errors } from "./errors";
import { home } from "./home";
import { landing } from "./landing";
import { legal } from "./legal";
import { library } from "./library";
import { modes } from "./modes";
import { nav } from "./nav";
import { notes } from "./notes";
import { plan } from "./plan";
import { session } from "./session";
import { settings } from "./settings";
import { welcome } from "./welcome";

export const namespaces = {
  admin,
  auth,
  call,
  chat,
  coach,
  common,
  credits,
  errors,
  home,
  landing,
  legal,
  library,
  modes,
  nav,
  notes,
  plan,
  session,
  settings,
  welcome,
};

export type Namespace = keyof typeof namespaces;
export type Messages = { [N in Namespace]: (typeof namespaces)[N]["de"] };

export function getMessages(locale: Locale): Messages {
  return Object.fromEntries(
    Object.entries(namespaces).map(([name, languages]) => [name, languages[locale]]),
  ) as Messages;
}
