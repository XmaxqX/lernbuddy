import { DatabaseError, emptyDatabase, files, insert, ME, MY_EMAIL, remove, type Row, rowsOf, update } from "./db";
import { functions } from "./functions";
import { session } from "./session";

/**
 * Stands in for the Supabase client: the same calls, answered from memory.
 * `student` sees only their own rows, like Row Level Security makes sure of in
 * the real app; the admin client sees everything.
 */
interface Answer {
  data: unknown;
  error: { message: string; code: string } | null;
  count: number | null;
}

type Compare = (value: unknown) => boolean;

class Query implements PromiseLike<Answer> {
  private filters: ((row: Row) => boolean)[] = [];
  private orders: { column: string; ascending: boolean; nullsFirst: boolean }[] = [];
  private action: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private values: Row[] = [];
  private conflict: string[] = [];
  private embedded: string[] = [];
  private returning = false;
  private counting = false;
  private only: "one" | "maybe" | null = null;
  private from = 0;
  private to = Infinity;

  constructor(
    private readonly table: string,
    everything: boolean,
  ) {
    if (!everything) this.filters.push((row) => (table === "profiles" ? row.id : row.user_id) === ME);
  }

  select(columns = "*", options: { count?: string; head?: boolean } = {}) {
    this.returning = true;
    this.counting = options.head === true;
    this.embedded = [...columns.matchAll(/(\w+)\(/g)].map((match) => match[1]);
    return this;
  }
  insert(values: Row | Row[]) {
    this.action = "insert";
    this.values = [values].flat();
    return this;
  }
  upsert(values: Row | Row[], options: { onConflict?: string } = {}) {
    this.action = "upsert";
    this.values = [values].flat();
    this.conflict = (options.onConflict ?? "id").split(",");
    return this;
  }
  update(values: Row) {
    this.action = "update";
    this.values = [values];
    return this;
  }
  delete() {
    this.action = "delete";
    return this;
  }

  private where(column: string, matches: Compare) {
    this.filters.push((row) => matches(row[column] ?? null));
    return this;
  }
  // As in SQL, a comparison with an empty field is never true.
  eq = (column: string, wanted: unknown) => this.where(column, (value) => value !== null && value === wanted);
  neq = (column: string, wanted: unknown) => this.where(column, (value) => value !== null && value !== wanted);
  is = (column: string, wanted: unknown) => this.where(column, (value) => value === wanted);
  in = (column: string, wanted: unknown[]) => this.where(column, (value) => wanted.includes(value));
  gt = (column: string, limit: string | number) => this.where(column, (value) => value !== null && (value as typeof limit) > limit);
  gte = (column: string, limit: string | number) => this.where(column, (value) => value !== null && (value as typeof limit) >= limit);
  lt = (column: string, limit: string | number) => this.where(column, (value) => value !== null && (value as typeof limit) < limit);
  lte = (column: string, limit: string | number) => this.where(column, (value) => value !== null && (value as typeof limit) <= limit);
  ilike = (column: string, pattern: string) => {
    const source = pattern
      .split(/(\\.|%|_)/)
      .map((part) => (part === "%" ? "[\\s\\S]*" : part === "_" ? "[\\s\\S]" : part.replace(/^\\/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
      .join("");
    const expression = new RegExp(`^${source}$`, "i");
    return this.where(column, (value) => typeof value === "string" && expression.test(value));
  };

  order(column: string, { ascending = true, nullsFirst = !ascending }: { ascending?: boolean; nullsFirst?: boolean } = {}) {
    this.orders.push({ column, ascending, nullsFirst });
    return this;
  }
  limit(count: number) {
    this.to = this.from + count;
    return this;
  }
  range(from: number, to: number) {
    this.from = from;
    this.to = to + 1;
    return this;
  }
  single() {
    this.only = "one";
    return this;
  }
  maybeSingle() {
    this.only = "maybe";
    return this;
  }

  then<A = Answer, B = never>(resolve?: ((answer: Answer) => A | PromiseLike<A>) | null, reject?: ((reason: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve()
      .then(() => this.run())
      .then(resolve, reject);
  }

  private run(): Answer {
    try {
      return this.answer(this.execute());
    } catch (error) {
      if (error instanceof DatabaseError) return failure(error.message, error.code);
      throw error;
    }
  }

  private execute(): Row[] {
    const all = rowsOf(this.table);
    if (this.action === "insert") return this.values.map((values) => insert(this.table, values));
    if (this.action === "upsert") {
      return this.values.map((values) => {
        const existing = all.find((row) => this.conflict.every((column) => row[column] === values[column]));
        return existing ? update(this.table, existing, values) : insert(this.table, values);
      });
    }
    const found = all.filter((row) => this.filters.every((matches) => matches(row)));
    if (this.action === "update") return found.map((row) => update(this.table, row, this.values[0]));
    if (this.action === "delete") {
      remove(this.table, found);
      return found;
    }
    return this.sorted(found);
  }

  private sorted(rows: Row[]): Row[] {
    return [...rows].sort((a, b) => {
      for (const { column, ascending, nullsFirst } of this.orders) {
        const [x, y] = [a[column] ?? null, b[column] ?? null];
        if (x === y) continue;
        if (x === null || y === null) return (x === null) === nullsFirst ? -1 : 1;
        const order = typeof x === "string" && typeof y === "string" && column === "name" ? x.localeCompare(y) : x < y ? -1 : 1;
        if (order !== 0) return ascending ? order : -order;
      }
      return 0;
    });
  }

  private answer(rows: Row[]): Answer {
    if (this.counting) return { data: null, error: null, count: rows.length };
    if (!this.returning) return { data: null, error: null, count: null };
    const page = rows.slice(this.from, this.to).map((row) => structuredClone({ ...row, ...this.embed(row) }));
    if (this.only === null) return { data: page, error: null, count: null };
    if (page.length > 1 || (page.length === 0 && this.only === "one")) return failure("not exactly one row", "PGRST116");
    return { data: page[0] ?? null, error: null, count: null };
  }

  /** subjects(name) -> the row that subject_id points to. */
  private embed(row: Row): Row {
    return Object.fromEntries(
      this.embedded.map((table) => [table, rowsOf(table).find((other) => other.id === row[`${table.replace(/s$/, "")}_id`]) ?? null]),
    );
  }
}

const failure = (message: string, code: string): Answer => ({ data: null, error: { message, code }, count: null });

const bucket = {
  async upload(path: string, content: Blob | Uint8Array<ArrayBuffer>, options: { contentType?: string } = {}) {
    files.set(path, content instanceof Blob ? content : new Blob([content], { type: options.contentType }));
    return { data: { path }, error: null };
  },
  async download(path: string) {
    const data = files.get(path);
    return data ? { data, error: null } : { data: null, error: new Error("Object not found") };
  },
  async exists(path: string) {
    return { data: files.has(path), error: null };
  },
  async info(path: string) {
    const file = files.get(path);
    return file ? { data: { size: file.size }, error: null } : { data: null, error: new Error("Object not found") };
  },
  async list(prefix: string) {
    const names = [...files.keys()].filter((path) => path.startsWith(`${prefix}/`)).map((path) => ({ name: path.slice(prefix.length + 1) }));
    return { data: names, error: null };
  },
  async remove(paths: string[]) {
    for (const path of paths) files.delete(path);
    return { data: null, error: null };
  },
  async createSignedUrl(path: string) {
    const file = files.get(path);
    return file ? { data: { signedUrl: URL.createObjectURL(file) }, error: null } : { data: null, error: new Error("Object not found") };
  },
  async createSignedUrls(paths: string[]) {
    return { data: paths.flatMap((path) => (files.has(path) ? [{ path, signedUrl: URL.createObjectURL(files.get(path) as Blob) }] : [])), error: null };
  },
};

const auth = {
  getClaims: async () => ({ data: session.signedIn ? { claims: { sub: ME, email: MY_EMAIL } } : null, error: null }),
  getSession: async () => ({ data: { session: session.signedIn ? { user: { id: ME }, access_token: "demo" } : null } }),
  signInWithOtp: async () => ({ error: null }),
  signInWithOAuth: async () => ({ error: null }),
  // Any code will do.
  verifyOtp: async () => {
    session.signedIn = true;
    return { error: null };
  },
  signOut: async () => {
    session.signedIn = false;
    return { error: null };
  },
  admin: {
    deleteUser: async () => {
      emptyDatabase();
      return { error: null };
    },
  },
};

function connect(everything: boolean) {
  return {
    from: (table: string) => new Query(table, everything),
    async rpc(name: string, args: Record<string, unknown> = {}) {
      try {
        const run = functions[name];
        if (!run) throw new Error(`The demo has no function "${name}".`);
        return { data: structuredClone(run(args)), error: null };
      } catch (error) {
        if (error instanceof DatabaseError) return failure(error.message, error.code);
        throw error;
      }
    },
    storage: { from: () => bucket },
    auth,
  };
}

const student = connect(false);
const everything = connect(true);

export const createClient = () => student;
export const createAdminClient = () => everything;
