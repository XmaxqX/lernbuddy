import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { AfterCall } from "@/components/call/after-call";
import { CallScreen } from "@/components/call/call-screen";
import { TabsFrame } from "@/components/shell/tabs-frame";
import { requireUser } from "@/lib/auth";
import { findSummaryOf } from "@/lib/data/sessions";
import { getCall, getTranscript, toCallState } from "@/lib/voice/session";
import { isOpen } from "@/lib/voice/types";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("call");
  return { title: t("screenTitle") };
}

/** The running call. Once it is over, this leads to the notes about it, or says why there are none. */
export default async function CallPage({ params }: PageProps<"/call/[sessionId]">) {
  const user = await requireUser();
  const id = z.uuid().safeParse((await params).sessionId);
  const session = id.success ? await getCall(user.id, id.data) : null;
  if (!session) notFound();
  if (isOpen(session.status)) {
    return <CallScreen key={session.id} state={toCallState(session)} turns={await getTranscript(session.id)} />;
  }
  const summaryId = await findSummaryOf(session.id);
  if (summaryId) redirect(`/sessions/${summaryId}`);
  return (
    <TabsFrame>
      <AfterCall call={toCallState(session)} connectedSeconds={Number(session.connected_seconds)} />
    </TabsFrame>
  );
}
