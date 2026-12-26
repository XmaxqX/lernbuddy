import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { OpenCall } from "@/components/call/open-call";
import { PreCall } from "@/components/call/pre-call";
import { EmptyPage, Page } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { getBalance } from "@/lib/credits";
import { listDocuments } from "@/lib/data/documents";
import { getProfile } from "@/lib/data/profile";
import { listSubjects } from "@/lib/data/subjects";
import { serverEnv } from "@/lib/env";
import { isLearningMode } from "@/lib/tutor/modes";
import { callsEnabled } from "@/lib/voice/provider";
import { getOpenCall } from "@/lib/voice/session";
import type { VoiceProviderId } from "@/lib/voice/types";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("call");
  return { title: t("title") };
}

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);

/** Links from other pages can preset ?mode=, ?subject=, ?document= and ?topic=. */
export default async function PreCallPage({ searchParams }: PageProps<"/call">) {
  const user = await requireUser();
  // First: it may give a credit back that the balance should show.
  const open = await getOpenCall(user.id);
  const [params, t, documents, subjects, profile, balance] = await Promise.all([
    searchParams,
    getTranslations("call"),
    listDocuments(),
    listSubjects(),
    getProfile(),
    getBalance(user.id),
  ]);
  const ready = documents.filter((document) => document.status === "ready");
  const document = ready.find((item) => item.id === one(params.document));
  const mode = one(params.mode);
  const subject = z.uuid().safeParse(one(params.subject));

  return (
    <Page title={t("title")} intro={t("intro")}>
      {open ? (
        <OpenCall call={open} />
      ) : !callsEnabled() ? (
        <EmptyPage
          title={t("offTitle")}
          action={
            <Button asChild>
              <Link href="/chat">{t("chatInstead")}</Link>
            </Button>
          }
        >
          {t("offBody")}
        </EmptyPage>
      ) : (
        <PreCall
          key={JSON.stringify(params)}
          initialMode={isLearningMode(mode) ? mode : profile.preferredMode}
          initialLanguage={profile.tutorLanguage}
          initialSubjectId={subjects.find((item) => item.id === subject.data)?.id ?? document?.subjectId ?? null}
          initialDocumentIds={document ? [document.id] : []}
          topic={one(params.topic)?.slice(0, 200) ?? null}
          subjects={subjects}
          documents={ready.map(({ id, name, topic, subjectId }) => ({ id, name, topic, subjectId }))}
          balance={balance}
          provider={serverEnv().VOICE_PROVIDER as VoiceProviderId}
        />
      )}
    </Page>
  );
}
