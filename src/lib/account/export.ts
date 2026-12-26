import "server-only";

import { Zip, ZipDeflate, ZipPassThrough } from "fflate";

import { log } from "../log";
import { createAdminClient } from "../supabase/admin";
import type { ChatAttachment } from "../chat/types";

/** Every table with personal data. Search chunks are left out: they only repeat the uploaded files. */
export const EXPORTED_TABLES = [
  "subjects",
  "exams",
  "documents",
  "chat_threads",
  "chat_messages",
  "quiz_answers",
  "voice_sessions",
  "transcripts",
  "credit_ledger",
  "purchases",
  "billing_customers",
  "session_summaries",
  "study_notes",
  "topic_mastery",
  "flashcards",
  "flashcard_reviews",
  "study_plan_items",
  "usage_events",
] as const;

const PAGE = 1000;

async function readAll(table: (typeof EXPORTED_TABLES)[number], userId: string): Promise<Record<string, unknown>[]> {
  const admin = createAdminClient();
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.from(table).select("*").eq("user_id", userId).order(table === "billing_customers" ? "user_id" : "id").range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    // Read page by page in a stable order, handed over in the order it happened.
    if (data.length < PAGE) return rows.sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
  }
}

/** File names that survive every operating system, each used once. */
export function uniqueNames(): (name: string) => string {
  const used = new Set<string>();
  return (name) => {
    const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim().slice(0, 120) || "file";
    const dot = safe.lastIndexOf(".");
    const [stem, extension] = dot > 0 ? [safe.slice(0, dot), safe.slice(dot)] : [safe, ""];
    let candidate = safe;
    for (let i = 2; used.has(candidate.toLowerCase()); i += 1) candidate = `${stem} (${i})${extension}`;
    used.add(candidate.toLowerCase());
    return candidate;
  };
}

/**
 * Right of access: one ZIP with data.json and all original files. Waits for the
 * download before it fetches the next file, so a full library never has to fit
 * into memory.
 */
export function exportAccount(userId: string, email: string | null): ReadableStream<Uint8Array> {
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  void writeZip(userId, email, writable.getWriter());
  return readable;
}

async function writeZip(userId: string, email: string | null, out: WritableStreamDefaultWriter<Uint8Array>): Promise<void> {
  // A broken download makes out.ready fail as well, which is where it is handled.
  const ignore = () => undefined;
  const zip = new Zip((error, chunk, final) => {
    if (error) return void out.abort(error).catch(ignore);
    void out.write(chunk).catch(ignore);
    if (final) void out.close().catch(ignore);
  });
  const add = async (entry: ZipDeflate | ZipPassThrough, bytes: Uint8Array) => {
    zip.add(entry);
    entry.push(bytes, true);
    await out.ready;
  };

  try {
    const admin = createAdminClient();
    const { data: profile, error } = await admin.from("profiles").select("*").eq("id", userId).single();
    if (error) throw new Error(error.message);
    const tables = Object.fromEntries(await Promise.all(EXPORTED_TABLES.map(async (table) => [table, await readAll(table, userId)] as const)));
    // Withdrawals outlive the account, so they only know the order they are about.
    const orders = tables.purchases.map((order) => String(order.id));
    const { data: withdrawals } = await admin.from("withdrawals").select("*").in("purchase_id", orders);
    const json = JSON.stringify({ exported_at: new Date().toISOString(), email, profile, ...tables, withdrawals: withdrawals ?? [] }, null, 2);
    await add(new ZipDeflate("data.json", { level: 6 }), new TextEncoder().encode(json));

    const name = uniqueNames();
    const files = [
      ...tables.documents.map((row) => ({ path: String(row.storage_path), name: `files/${name(String(row.name))}` })),
      ...tables.chat_messages.flatMap((row) =>
        ((row.attachments ?? []) as ChatAttachment[]).map((photo) => ({
          path: photo.path,
          name: `chat-photos/${name(`${photo.name.replace(/\.[a-z0-9]+$/i, "")}.jpg`)}`,
        })),
      ),
    ];
    for (const file of files) {
      const { data, error: downloadError } = await admin.storage.from("uploads").download(file.path);
      if (downloadError) {
        log.warn("account.export_file_missing", { userId, error: downloadError });
        continue;
      }
      // PDFs, photos and Office files are compressed already.
      await add(new ZipPassThrough(file.name), new Uint8Array(await data.arrayBuffer()));
    }
    zip.end();
    log.info("account.exported", { userId, files: files.length });
  } catch (error) {
    log.warn("account.export_stopped", { userId, error });
    await out.abort(error).catch(ignore);
  }
}
