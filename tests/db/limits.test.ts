import { beforeAll, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "./database";

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});

const START = Date.parse("2027-01-11T15:00:00Z");
const take = (keys: string[], limits: number[], second: number, window = 60) =>
  t.asServer(async () => {
    const { rows } = await t.db.query<{ wait: number }>("select public.rate_limit_take($1, $2, $3, $4) as wait", [
      keys,
      limits,
      window,
      new Date(START + second * 1000).toISOString(),
    ]);
    return rows[0].wait;
  });

describe("limits in a sliding window", () => {
  it("allow so many in any 60 seconds, not per calendar minute", async () => {
    for (const second of [0, 10, 50]) expect(await take(["a"], [3], second)).toBe(0);
    expect(await take(["a"], [3], 55)).toBe(5); // the one from second 0 leaves at 60
    expect(await take(["a"], [3], 59)).toBe(1);
    expect(await take(["a"], [3], 60)).toBe(0);
    expect(await take(["a"], [3], 61)).toBe(9);
  });

  it("don't count what they refuse", async () => {
    expect(await take(["b"], [1], 0)).toBe(0);
    for (const second of [10, 20, 30]) expect(await take(["b"], [1], second)).toBe(60 - second);
    expect(await take(["b"], [1], 60)).toBe(0);
  });

  it("hold for a student and for an address, and only count when both agree", async () => {
    for (let student = 0; student < 4; student += 1) expect(await take([`user:${student}`, "school"], [2, 4], student)).toBe(0);
    expect(await take(["user:9", "school"], [2, 4], 5)).toBe(55);
    // The refused request left no trace with the student.
    expect(await take(["user:9"], [1], 6)).toBe(0);
  });

  it("are none of the students' business", async () => {
    const student = await t.createStudent();
    await expect(t.asStudent(student, () => t.db.query("select public.rate_limit_take(array['x'], array[1], 60)"))).rejects.toThrow(/permission denied/);
    await expect(t.asStudent(student, () => t.db.query("select * from public.rate_limit_hits"))).rejects.toThrow(/permission denied/);
  });
});

describe("purchases", () => {
  it("get a number people can read out", async () => {
    const student = await t.createStudent();
    const { rows } = await t.asServer(() =>
      t.db.query<{ order_number: string; status: string }>("insert into public.purchases (user_id, credits, amount_cents) values ($1, 5, 1999) returning *", [student]),
    );
    expect(rows[0]).toMatchObject({ status: "open", order_number: expect.stringMatching(/^LB-[0-9A-F]{8}$/) });
  });

  it("can only be read by whoever made them, and written by nobody but the server", async () => {
    const [mia, max] = [await t.createStudent(), await t.createStudent()];
    await t.asServer(() => t.db.query("insert into public.purchases (user_id, credits, amount_cents) values ($1, 1, 499)", [mia]));
    const seen = (student: string) => t.asStudent(student, async () => (await t.db.query("select * from public.purchases")).rows.length);
    expect(await seen(mia)).toBe(1);
    expect(await seen(max)).toBe(0);
    await expect(t.asStudent(mia, () => t.db.query("insert into public.purchases (user_id, credits, amount_cents, status) values ($1, 10, 1, 'paid')", [mia]))).rejects.toThrow(/permission denied/);
    await expect(t.asStudent(mia, () => t.db.query("update public.purchases set status = 'paid'"))).rejects.toThrow(/permission denied/);
    await expect(t.asStudent(mia, () => t.db.query("select * from public.billing_customers"))).rejects.toThrow(/permission denied/);
  });

  it("students can't declare themselves human", async () => {
    const student = await t.createStudent();
    await expect(t.asStudent(student, () => t.db.query("update public.profiles set human_checked_at = now()"))).rejects.toThrow(/permission denied/);
  });
});

describe("withdrawals", () => {
  const send = (purchase: string | null, credits: number | null = null) =>
    t.asServer(() =>
      t.db.query<{ id: string }>("insert into public.withdrawals (name, email, order_number, credits, purchase_id) values ('Mia', 'mia@example.at', 'LB-1', $1, $2) returning id", [
        credits,
        purchase,
      ]),
    );

  it("outlive the account, because the money still has to go back", async () => {
    const student = await t.createStudent();
    const { rows } = await t.asServer(() => t.db.query<{ id: string }>("insert into public.purchases (user_id, credits, amount_cents) values ($1, 5, 1999) returning id", [student]));
    const [{ id }] = (await send(rows[0].id)).rows;
    await t.db.query("delete from auth.users where id = $1", [student]);
    const left = await t.db.query<{ purchase_id: string | null }>("select purchase_id from public.withdrawals where id = $1", [id]);
    expect(left.rows).toEqual([{ purchase_id: null }]);
  });

  it("are only for the server", async () => {
    await send(null, 2);
    const student = await t.createStudent();
    await expect(t.asStudent(student, () => t.db.query("select * from public.withdrawals"))).rejects.toThrow(/permission denied/);
    await expect(send(null, 0)).rejects.toThrow(/check constraint/);
  });
});
