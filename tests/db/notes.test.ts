import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "./database";

let t: TestDatabase;
let student: string;

beforeAll(async () => {
  t = await createTestDatabase();
});
beforeEach(async () => {
  student = await t.createStudent();
});

async function rows<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await t.asServer(() => t.db.query<T>(sql, params))).rows;
}
const one = async <T>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0];

interface Summary {
  id: string;
  status: string;
}
const open = (kind: "chat" | "voice", source: string, now = "now()") =>
  one<Summary>(`select * from open_session_summary($1, '${kind}', $2, ${now})`, [student, source]);
const commit = (summary: string, changes: object) =>
  one<{ done: boolean }>("select commit_session_notes($1, $2, $3) as done", [student, summary, JSON.stringify(changes)]);
const thread = async (lastMessage: string, messages: number) => {
  const { id } = await one<{ id: string }>(`insert into chat_threads (user_id, last_message_at) values ($1, ${lastMessage}) returning id`, [student]);
  for (let i = 0; i < messages; i += 1) {
    await rows(`insert into chat_messages (user_id, thread_id, role, content, created_at) values ($1, $2, 'student', 'x', ${lastMessage})`, [student, id]);
  }
  return id;
};

const changes = {
  notes_insert: [{ subject_id: null, topic: "Brüche", type: "mistake", content: "Addiert Nenner", example: "1/2 + 1/3 = 2/5" }],
  mastery: [{ subject_id: null, topic: "Brüche", score: 40, previous_score: null, trend: "new", correct_count: 1, incorrect_count: 2, session_count: 1 }],
  flashcards: [{ subject_id: null, topic: "Brüche", question: "Wie addiert man Brüche?", answer: "Gleicher Nenner" }],
  summary: { title: "Brüche", summary: "Geübt.", topics: ["Brüche"], next_step: "Mehr", progress: [] },
};

describe("session summaries", () => {
  it("continue when the student comes back to the chat soon, and start fresh later", async () => {
    const chat = await thread("now()", 2);
    const first = await open("chat", chat);
    await commit(first.id, changes);
    const again = await open("chat", chat);
    expect(again).toMatchObject({ id: first.id, status: "pending" });
    await commit(again.id, changes);
    expect((await open("chat", chat, "now() + interval '3 hours'")).id).not.toBe(first.id);
  });

  it("exist once per call", async () => {
    const call = crypto.randomUUID();
    const first = await open("voice", call);
    await commit(first.id, changes);
    expect(await open("voice", call, "now() + interval '1 day'")).toMatchObject({ id: first.id, status: "ready" });
  });
});

describe("writing notes", () => {
  it("happens once per summary, even if the job runs twice", async () => {
    const summary = await open("voice", crypto.randomUUID());
    expect((await commit(summary.id, changes)).done).toBe(true);
    expect((await commit(summary.id, changes)).done).toBe(false);
    expect(await rows("select id from study_notes where user_id = $1", [student])).toHaveLength(1);
    expect(await rows("select id from flashcards where user_id = $1", [student])).toHaveLength(1);
  });

  it("is all or nothing", async () => {
    const summary = await open("voice", crypto.randomUUID());
    await expect(commit(summary.id, { ...changes, mastery: [{ ...changes.mastery[0], score: 500 }] })).rejects.toThrow();
    expect(await rows("select id from study_notes where user_id = $1", [student])).toHaveLength(0);
  });

  it("keeps the student's words even if a change slips through", async () => {
    const { id } = await one<{ id: string }>(
      "insert into study_notes (user_id, topic, type, content, edited_at) values ($1, 'Brüche', 'mistake', 'Meine Worte', now()) returning id",
      [student],
    );
    const summary = await open("voice", crypto.randomUUID());
    await commit(summary.id, { ...changes, notes_insert: [], notes_update: [{ id, content: "Andere Worte", example: "neu", occurrences: 2, resolved: true }] });
    expect(await one("select content, example, occurrences, resolved from study_notes where id = $1", [id])).toEqual({
      content: "Meine Worte",
      example: null,
      occurrences: 2,
      resolved: true,
    });
  });

  it("can't change another student's notes", async () => {
    const other = await t.createStudent();
    const { id } = await one<{ id: string }>("insert into study_notes (user_id, topic, type, content) values ($1, 'X', 'mistake', 'privat') returning id", [other]);
    const summary = await open("voice", crypto.randomUUID());
    await commit(summary.id, { ...changes, notes_update: [{ id, content: "überschrieben" }] });
    expect(await one("select content from study_notes where id = $1", [id])).toEqual({ content: "privat" });
    await expect(one("select commit_session_notes($1, $2, '{}')", [other, summary.id])).rejects.toThrow("not_found");
  });
});

describe("forgotten sessions", () => {
  const due = () => rows<{ kind: string; source_id: string }>("select kind, source_id from sessions_to_note(now(), $1)", [student]);

  it("are chats without news for half an hour, once", async () => {
    await thread("now() - interval '10 minutes'", 3);
    await thread("now() - interval '2 hours'", 1);
    await thread("now() - interval '30 days'", 3);
    const idle = await thread("now() - interval '2 hours'", 3);
    expect(await due()).toEqual([{ kind: "chat", source_id: idle }]);
    const summary = await open("chat", idle);
    const { last } = await one<{ last: string }>("select max(created_at)::text as last from chat_messages where thread_id = $1", [idle]);
    await commit(summary.id, { ...changes, noted_until: last });
    expect(await due()).toEqual([]);
  });

  it("are calls that ended without a word from the browser", async () => {
    const call = (seconds: number, ended: string) =>
      one<{ id: string }>(
        `insert into voice_sessions (user_id, request_id, provider, status, credit_state, connected_seconds, ended_at)
         values ($1, gen_random_uuid(), 'mock', 'expired', 'consumed', $2, ${ended}) returning id`,
        [student, seconds],
      );
    await call(5, "now() - interval '5 minutes'");
    await call(300, "now()");
    const { id } = await call(300, "now() - interval '5 minutes'");
    expect(await due()).toEqual([{ kind: "voice", source_id: id }]);
    await open("voice", id);
    expect(await due()).toEqual([]);
  });
});

describe("flashcards", () => {
  it("move through the boxes and come back later each time", async () => {
    const { id } = await one<{ id: string }>("insert into flashcards (user_id, topic, question, answer) values ($1, 'X', 'Q', 'A') returning id", [student]);
    const review = async (knew: boolean) =>
      (
        await t.asStudent(student, () =>
          t.db.query<{ box: number; days: number }>(
            "select box, round(extract(epoch from due_at - now()) / 86400)::int as days from review_flashcard($1, $2)",
            [id, knew],
          ),
        )
      ).rows[0];
    expect(await review(true)).toEqual({ box: 2, days: 3 });
    expect(await review(true)).toEqual({ box: 3, days: 7 });
    expect(await review(false)).toEqual({ box: 1, days: 1 });
    const other = await t.createStudent();
    await expect(t.asStudent(other, () => t.db.query("select review_flashcard($1, true)", [id]))).rejects.toThrow("not_found");
    expect(await rows("select knew_it from flashcard_reviews where flashcard_id = $1 order by id", [id])).toHaveLength(3);
  });
});
