import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";

const MIGRATIONS = path.resolve(import.meta.dirname, "../../supabase/migrations");

/** The parts of a Supabase database the migrations build on. */
const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb not null default '{}',
    created_at timestamptz not null default now()
  );
  create function auth.uid() returns uuid language sql stable as $$
    select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
  $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  create schema extensions;
  grant usage on schema extensions to anon, authenticated, service_role;
`;

export interface VoiceSession {
  id: string;
  status: "reserved" | "active" | "paused" | "ended" | "expired" | "failed";
  credit_state: "reserved" | "consumed" | "refunded";
  connected_seconds: number;
  end_reason: string | null;
  reconnect_count: number;
  provider_seconds: number | null;
  provider_conversation_ids: string[];
}

/** The real migrations in an in-memory Postgres. No Docker needed. */
export async function createTestDatabase() {
  const db = new PGlite({ extensions: { vector } });
  await db.exec(SUPABASE_STUB);
  const files = (await readdir(MIGRATIONS)).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) {
    if (file.includes("_storage")) continue; // needs Supabase Storage
    await db.exec(await readFile(path.join(MIGRATIONS, file), "utf8"));
  }

  async function asRole<T>(role: "authenticated" | "service_role" | "anon", userId: string | null, run: () => Promise<T>) {
    await db.exec(`set role ${role}`);
    await db.query("select set_config('request.jwt.claims', $1, false)", [userId ? JSON.stringify({ sub: userId }) : ""]);
    try {
      return await run();
    } finally {
      await db.exec("reset role");
      await db.query("select set_config('request.jwt.claims', '', false)");
    }
  }

  return {
    db,
    asStudent: <T>(userId: string, run: () => Promise<T>) => asRole("authenticated", userId, run),
    asServer: <T>(run: () => Promise<T>) => asRole("service_role", null, run),
    asVisitor: <T>(run: () => Promise<T>) => asRole("anon", null, run),
    async createStudent(email = `${crypto.randomUUID()}@example.org`) {
      const { rows } = await db.query<{ id: string }>("insert into auth.users (email) values ($1) returning id", [email]);
      return rows[0].id;
    },
  };
}

export type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;
