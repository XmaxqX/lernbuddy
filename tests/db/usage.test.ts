import { beforeAll, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "./database";

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});

const spent = async (since: string) =>
  (await t.db.query<{ spent: string }>("select public.usage_spent_since($1) as spent", [since])).rows[0].spent;

it("adds up what text AI has cost since a point in time, without calls", async () => {
  const student = await t.createStudent();
  await t.asServer(() =>
    t.db.query(
      `insert into public.usage_events (user_id, kind, provider, model, est_cost_usd, created_at) values
        ($1, 'chat', 'x', 'a', 0.25, '2027-01-11T08:00Z'), ($1, 'notes', 'x', 'b', 0.5, '2027-01-11T09:00Z'),
        ($1, 'voice', 'x', 'c', 1.2, '2027-01-11T09:00Z'), ($1, 'chat', 'x', 'a', 4, '2027-01-10T23:59Z')`,
      [student],
    ),
  );
  expect(Number(await t.asServer(() => spent("2027-01-11T00:00Z")))).toBe(0.75);
  expect(Number(await t.asServer(() => spent("2027-01-12T00:00Z")))).toBe(0);
  await expect(t.asStudent(student, () => spent("2027-01-11T00:00Z"))).rejects.toThrow(/permission denied/);
});
