import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { AfterCall } from "@/components/call/after-call";
import { CallScreen } from "@/components/call/call-screen";
import { requireUser } from "@/lib/auth";
import { getCall, getTranscript, toCallState } from "@/lib/voice/session";
import { isOpen } from "@/lib/voice/types";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("call");
  return { title: t("screenTitle") };
}

/** The running call. Once it is over, the same address shows what became of it. */
export default async function CallPage({ params }: PageProps<"/call/[sessionId]">) {
  const user = await requireUser();
  const id = z.uuid().safeParse((await params).sessionId);
  const session = id.success ? await getCall(user.id, id.data) : null;
  if (!session) notFound();
  const turns = await getTranscript(session.id);
  const state = toCallState(session);
  if (isOpen(session.status)) return <CallScreen key={session.id} state={state} turns={turns} />;
  return <AfterCall call={state} connectedSeconds={Number(session.connected_seconds)} turns={turns} />;
}
