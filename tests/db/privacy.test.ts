import { beforeAll, describe, expect, it } from "vitest";

import { EXPORTED_TABLES, uniqueNames } from "@/lib/account/export";

import { createTestDatabase, type TestDatabase } from "./database";

let t: TestDatabase;
const rows = async <T>(sql: string) => (await t.db.query<T>(sql)).rows;

beforeAll(async () => {
  t = await createTestDatabase();
});

// These look at the schema itself, so a table added later can't be forgotten.
describe("every table", () => {
  it("is protected by Row Level Security", async () => {
    const open = await rows(
      "select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity",
    );
    expect(open).toEqual([]);
  });

  it("only has policies about the student's own rows", async () => {
    const policies = await rows<{ tablename: string; rule: string }>(
      "select tablename, concat(qual, ' ', with_check) as rule from pg_policies where schemaname = 'public'",
    );
    expect(policies.length).toBeGreaterThan(10);
    for (const { tablename, rule } of policies) expect(rule, tablename).toContain("auth.uid()");
  });

  it("is emptied with the account, except for anonymous usage numbers", async () => {
    const owned = await rows<{ table_name: string }>(
      "select table_name from information_schema.columns where table_schema = 'public' and column_name = 'user_id' order by 1",
    );
    const links = await rows<{ table_name: string; on_delete: string }>(`
      select conrelid::regclass::text as table_name, confdeltype::text as on_delete
      from pg_constraint where contype = 'f' and confrelid = 'auth.users'::regclass`);
    const onDelete = new Map(links.map((link) => [link.table_name, link.on_delete]));
    expect(onDelete.get("profiles")).toBe("c");
    for (const { table_name } of owned) expect(onDelete.get(table_name), table_name).toBe(table_name === "usage_events" ? "n" : "c");
  });

  it("is part of the export, unless it only repeats or schedules something", async () => {
    const owned = await rows<{ table_name: string }>(
      "select table_name from information_schema.columns where table_schema = 'public' and column_name = 'user_id'",
    );
    const missing = owned.map((row) => row.table_name).filter((name) => !(EXPORTED_TABLES as readonly string[]).includes(name));
    expect(missing.sort()).toEqual(["document_chunks", "jobs"]);
  });
});

describe("file names in the export", () => {
  it("are unique and work on every system", () => {
    const name = uniqueNames();
    expect(name("Mathe.pdf")).toBe("Mathe.pdf");
    expect(name("mathe.pdf")).toBe("mathe (2).pdf");
    expect(name("Mathe.pdf")).toBe("Mathe (3).pdf");
    expect(name("../../etc/passwd")).toBe(".._.._etc_passwd");
    expect(name('Was ist 1/2? "Brüche".docx')).toBe("Was ist 1_2_ _Brüche_.docx");
    expect(name("  ")).toBe("file");
  });
});
