import { createFormatter, createTranslator, type NamespaceKeys, type NestedKeyOf } from "next-intl";

import type { Messages } from "@/i18n/messages";

import { intl } from "../server/session";

export async function getTranslations<N extends NamespaceKeys<Messages, NestedKeyOf<Messages>>>(namespace: N) {
  return createTranslator({ ...intl(), namespace });
}
export const getFormatter = async () => createFormatter(intl());
export const getLocale = async () => intl().locale;
