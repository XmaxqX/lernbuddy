import type { Metadata } from "next";
import { getLocale } from "next-intl/server";

import { LegalText } from "@/components/legal/legal-text";
import { imprint } from "@/lib/legal/imprint";

export async function generateMetadata(): Promise<Metadata> {
  return { title: imprint(await getLocale()).title };
}

export default async function ImprintPage() {
  return <LegalText text={imprint(await getLocale())} />;
}
