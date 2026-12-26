import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { ChatView } from "@/components/chat/chat-view";
import { getMessages, getScore, getThread } from "@/lib/chat/store";
import { listDocuments } from "@/lib/data/documents";
import { listSubjects } from "@/lib/data/subjects";
import { needsHumanCheck } from "@/lib/turnstile";

export async function generateMetadata({ params }: PageProps<"/chat/[threadId]">): Promise<Metadata> {
  const id = z.uuid().safeParse((await params).threadId);
  const [t, thread] = await Promise.all([getTranslations("chat"), id.success ? getThread(id.data) : null]);
  return { title: thread?.title || t("title") };
}

export default async function ThreadPage({ params }: PageProps<"/chat/[threadId]">) {
  const id = z.uuid().safeParse((await params).threadId);
  if (!id.success) notFound();
  const thread = await getThread(id.data);
  if (!thread) notFound();
  const [messages, score, documents, subjects, checkHuman] = await Promise.all([
    getMessages(thread.id),
    getScore(thread.id),
    listDocuments(),
    listSubjects(),
    needsHumanCheck(),
  ]);

  return (
    <ChatView
      key={thread.id}
      thread={thread}
      initialMessages={messages}
      initialScore={score}
      subjects={subjects}
      documents={documents
        .filter((document) => document.status === "ready")
        .map(({ id: documentId, name, topic, subjectId }) => ({ id: documentId, name, topic, subjectId }))}
      now={currentTime()}
      checkHuman={checkHuman}
    />
  );
}

/** Outside the component, because reading the clock isn't pure. */
function currentTime() {
  return Date.now();
}
