import { beforeAll, describe, expect, it } from "vitest";

import { mockVector } from "@/lib/ai/embeddings";

import { createTestDatabase, type TestDatabase } from "./database";

let t: TestDatabase;
let anna: string;
let ben: string;
const documents: Record<string, string> = {};

async function addDocument(userId: string, name: string, chunks: { page: number; content: string }[], subjectId: string | null = null) {
  const { rows } = await t.db.query<{ id: string }>(
    "insert into documents (user_id, name, storage_path, mime_type, size_bytes, status, subject_id) values ($1, $2, $3, 'application/pdf', 1, 'ready', $4) returning id",
    [userId, name, crypto.randomUUID(), subjectId],
  );
  for (const [index, chunk] of chunks.entries()) {
    await t.db.query(
      "insert into document_chunks (user_id, document_id, chunk_index, page_start, page_end, content, embedding) values ($1, $2, $3, $4, $4, $5, $6)",
      [userId, rows[0].id, index, chunk.page, chunk.content, JSON.stringify(mockVector(chunk.content))],
    );
  }
  documents[name] = rows[0].id;
}

interface Hit {
  document_name: string;
  page_start: number;
  content: string;
}

function search(userId: string, query: string, options: { documentIds?: string[]; subjectId?: string; vector?: boolean; as?: string } = {}) {
  const run = async () =>
    (
      await t.db.query<Hit>("select * from search_document_chunks($1, $2, $3, $4, $5, 3)", [
        userId,
        query,
        options.vector === false ? null : JSON.stringify(mockVector(query)),
        options.documentIds ?? null,
        options.subjectId ?? null,
      ])
    ).rows;
  return options.as ? t.asStudent(options.as, run) : t.asServer(run);
}

beforeAll(async () => {
  t = await createTestDatabase();
  anna = await t.createStudent();
  ben = await t.createStudent();
  const { rows } = await t.db.query<{ id: string }>("insert into subjects (user_id, name) values ($1, 'Biologie') returning id", [anna]);
  documents.biology = rows[0].id;
  await addDocument(anna, "Mathe", [
    { page: 1, content: "Quadratische Gleichungen löst man mit der kleinen Lösungsformel." },
    { page: 2, content: "Der Satz von Vieta verbindet Lösungen und Koeffizienten." },
    { page: 3, content: "Die Hypotenuse liegt gegenüber dem rechten Winkel." },
  ]);
  await addDocument(anna, "Bio", [{ page: 7, content: "Die Photosynthese findet in den Chloroplasten statt." }], rows[0].id);
  await addDocument(ben, "Geheim", [{ page: 1, content: "Bens Tagebuch über quadratische Gleichungen." }]);
});

describe("searching material", () => {
  it("finds the right page", async () => {
    const hits = await search(anna, "Wie löse ich eine quadratische Gleichung?");
    expect(hits[0]).toMatchObject({ document_name: "Mathe", page_start: 1 });
  });

  it("understands German word forms even without embeddings", async () => {
    const hits = await search(anna, "Lösung quadratischer Gleichung", { vector: false });
    expect(hits[0]).toMatchObject({ document_name: "Mathe", page_start: 1 });
    expect(await search(anna, "Aktienkurs", { vector: false })).toEqual([]);
    expect(await search(anna, "und der die", { vector: false })).toEqual([]);
  });

  it("survives whatever students type", async () => {
    for (const query of ["C++ & e-mail | x² - 5 !", "'); drop table documents; --", "http://a.b/c?d=e", "\\ :* <-> (", "½ √2 ∫ 3,5 -7", "", "👍"]) {
      expect(Array.isArray(await search(anna, query, { vector: false }))).toBe(true);
    }
  });

  it("can be limited to documents or a subject", async () => {
    const inBio = await search(anna, "quadratische Gleichungen", { documentIds: [documents.Bio] });
    expect(inBio.every((hit) => hit.document_name === "Bio")).toBe(true);
    const bySubject = await search(anna, "Lösungsformel", { subjectId: documents.biology });
    expect(bySubject.every((hit) => hit.document_name === "Bio")).toBe(true);
  });

  it("never returns another student's material", async () => {
    const names = (hits: Hit[]) => hits.map((hit) => hit.document_name);
    expect(names(await search(anna, "Tagebuch quadratische Gleichungen"))).not.toContain("Geheim");
    expect(names(await search(anna, "Tagebuch", { documentIds: [documents.Geheim] }))).toEqual([]);
    // Anna asks for Ben's rows directly from the browser: RLS says no.
    expect(await search(ben, "Tagebuch", { as: anna })).toEqual([]);
    expect(names(await search(ben, "Tagebuch", { as: ben }))).toContain("Geheim");
  });

  it("forgets a document when it is deleted", async () => {
    await addDocument(anna, "Weg", [{ page: 1, content: "Einmaliges Stichwort Xylophon." }]);
    expect(await search(anna, "Xylophon", { vector: false })).toHaveLength(1);
    await t.asStudent(anna, () => t.db.query("delete from documents where id = $1", [documents.Weg]));
    expect(await search(anna, "Xylophon", { vector: false })).toHaveLength(0);
  });
});

describe("ownership", () => {
  it("doesn't let a student attach their rows to someone else's", async () => {
    const { rows } = await t.db.query<{ id: string }>("insert into subjects (user_id, name) values ($1, 'Bens Fach') returning id", [ben]);
    await expect(
      t.asStudent(anna, () => t.db.query("insert into exams (user_id, subject_id, title, exam_date) values ($1, $2, 'x', '2027-02-01')", [anna, rows[0].id])),
    ).rejects.toThrow("foreign key");
    await expect(
      t.asStudent(anna, () => t.db.query("insert into subjects (user_id, name) values ($1, 'Fremd')", [ben])),
    ).rejects.toThrow("row-level security");
  });

  it("keeps processing state in the server's hands", async () => {
    await expect(
      t.asStudent(anna, () => t.db.query("update documents set status = 'ready' where id = $1", [documents.Mathe])),
    ).rejects.toThrow("permission denied");
    await t.asStudent(anna, () => t.db.query("update documents set name = 'Mathe 4. Klasse' where id = $1", [documents.Mathe]));
  });
});

describe("jobs", () => {
  const enqueue = async (ref: string) =>
    (await t.asServer(() => t.db.query<{ id: number }>("select jobs_enqueue('ingest_document', $1, $2) as id", [anna, ref]))).rows[0].id;
  const claim = async (id: number | null, now = "now()") =>
    (await t.asServer(() => t.db.query<{ id: number; attempts: number }>(`select * from jobs_claim($1, 5, ${now})`, [id]))).rows;
  const finish = async (id: number, error: string | null, retry = true) =>
    (await t.asServer(() => t.db.query<{ s: string }>("select jobs_finish($1, $2, $3) as s", [id, error, retry]))).rows[0].s;

  it("queues the same work once and hands it out once", async () => {
    const ref = crypto.randomUUID();
    const id = await enqueue(ref);
    expect(await enqueue(ref)).toBe(id);
    expect(await claim(id)).toHaveLength(1);
    expect(await claim(id)).toHaveLength(0);
    expect(await finish(id, null)).toBe("done");
    expect(await enqueue(ref)).not.toBe(id); // a retry after the end is new work
  });

  it("tries three times with growing pauses, then gives up", async () => {
    const id = await enqueue(crypto.randomUUID());
    await claim(id);
    expect(await finish(id, "timeout")).toBe("queued");
    expect(await claim(id)).toHaveLength(0);
    expect(await claim(id, "now() + interval '2 minutes'")).toHaveLength(1);
    expect(await finish(id, "timeout")).toBe("queued");
    expect(await claim(id, "now() + interval '6 minutes'")).toHaveLength(1);
    expect(await finish(id, "timeout")).toBe("failed");
  });

  it("doesn't retry what can't work, and rescues work from a crashed server", async () => {
    const broken = await enqueue(crypto.randomUUID());
    await claim(broken);
    expect(await finish(broken, "password", false)).toBe("failed");
    const lost = await enqueue(crypto.randomUUID());
    await claim(lost);
    expect(await claim(lost, "now() + interval '11 minutes'")).toMatchObject([{ attempts: 2 }]);
  });
});
