"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { useProblemText } from "@/components/library/use-problem-text";
import { useUploads } from "@/components/library/use-uploads";
import type { LibraryDocument } from "@/lib/data/documents";

import type { MaterialOption } from "./material-sheet";

/**
 * Documents to choose from, including ones attached right here: they are
 * uploaded to the library, selected at once and usable as soon as they are read.
 */
export function useMaterial(initial: MaterialOption[], subjectId: string | null, onAttached: (documentId: string) => void) {
  const problem = useProblemText();
  const [documents, setDocuments] = useState(initial);
  const [reading, setReading] = useState<{ id: string; name: string }[]>([]);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/documents").catch(() => null);
    if (!response?.ok) return;
    const body = (await response.json()) as { documents: LibraryDocument[] };
    setDocuments(
      body.documents
        .filter((document) => document.status === "ready")
        .map(({ id, name, topic, subjectId: subject }) => ({ id, name, topic, subjectId: subject })),
    );
    setReading((list) =>
      list.flatMap((item) => {
        const document = body.documents.find((candidate) => candidate.id === item.id);
        if (document?.status === "failed") {
          toast.error(`${document.name}: ${problem(document.problem, "reading_failed")}`);
          return [];
        }
        return document && document.status !== "ready" ? [{ id: document.id, name: document.name }] : [];
      }),
    );
  }, [problem]);

  const onRegistered = useCallback(
    (id: string) => {
      setReading((list) => [...list, { id, name: "" }]);
      onAttached(id);
      void refresh();
    },
    [onAttached, refresh],
  );
  const { uploads, upload, dismiss } = useUploads(onRegistered);

  useEffect(() => {
    if (reading.length === 0) return;
    const timer = setInterval(refresh, 2500);
    return () => clearInterval(timer);
  }, [reading.length, refresh]);

  return { documents, reading, uploads, dismiss, attach: (files: File[]) => void upload(files, subjectId) };
}
