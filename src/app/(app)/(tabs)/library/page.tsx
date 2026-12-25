import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { LibraryView } from "@/components/library/library-view";
import { listDocuments } from "@/lib/data/documents";
import { listSubjects } from "@/lib/data/subjects";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("library");
  return { title: t("title") };
}

export default async function LibraryPage() {
  const [documents, subjects] = await Promise.all([listDocuments(), listSubjects()]);
  return <LibraryView initialDocuments={documents} subjects={subjects} />;
}
