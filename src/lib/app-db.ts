import { mkdir, readdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
// The platform sets CURSOR_APP_ID wherever the app is published, and nowhere else.
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
// On globalThis, not in module variables: dev servers such as Next.js load this
// module more than once and reload it on edits, and each copy must share one database.
const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbLocal?: Promise<PGlite>;
  dbSqlite?: DatabaseSync;
  dbChain?: Promise<unknown>;
};

export type SqlQuery = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

export type SqlRunner = {
  query: SqlQuery;
  transaction<T>(fn: (query: SqlQuery) => Promise<T>): Promise<T>;
};

function serial<T>(fn: () => Promise<T>): Promise<T> {
  const previous = cache.dbChain ?? Promise.resolve();
  const run = previous.then(fn, fn);
  cache.dbChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function buildingNow(): boolean {
  const phase = process.env.NEXT_PHASE ?? "";
  return (
    process.env.npm_lifecycle_event === "build" ||
    phase.includes("build") ||
    process.argv.includes("build")
  );
}

/** AI Builders 纳米容器约 256MB。PGlite 会把 RSS 顶过上限，生产无 Postgres 时改用 SQLite。 */
function useSqlite(): boolean {
  if (databaseUrl !== "") return false;
  if (published) return false;
  if (buildingNow()) return false;
  return process.env.NODE_ENV === "production";
}

function sqlitePath(): string {
  const configured = process.env.SQLITE_PATH?.trim() ?? "";
  return configured !== "" ? configured : "data/cases.sqlite";
}

function bindSqlite(text: string, params: unknown[]): { sql: string; params: unknown[] } {
  const ordered: unknown[] = [];
  const sql = text.replace(/\$(\d+)/g, (_, index: string) => {
    ordered.push(params[Number(index) - 1] ?? null);
    return "?";
  });
  return { sql, params: ordered };
}

function sqliteAll<T>(db: DatabaseSync, text: string, params: unknown[]): T[] {
  const bound = bindSqlite(text, params);
  return db.prepare(bound.sql).all(...bound.params) as T[];
}

async function openSqlite(): Promise<DatabaseSync> {
  if (cache.dbSqlite) return cache.dbSqlite;
  const file = sqlitePath();
  await mkdir(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("create table if not exists schema_migrations (name text primary key)");
  const done = new Set(
    (db.prepare("select name from schema_migrations").all() as { name: string }[]).map((row) => row.name),
  );
  const files = (await readdir("migrations").catch(() => [])).filter((name) => name.endsWith(".sql")).sort();
  for (const fileName of files.filter((name) => !done.has(name))) {
    const migration = await readFile(`migrations/${fileName}`, "utf8");
    db.exec("begin");
    try {
      db.exec(migration);
      db.prepare("insert into schema_migrations (name) values (?)").run(fileName);
      db.exec("commit");
    } catch (error) {
      db.exec("rollback");
      throw error;
    }
  }
  cache.dbSqlite = db;
  return db;
}

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await cache.dbPool.query(text, params)).rows as T[];
  }
  if (useSqlite()) {
    return serial(async () => sqliteAll<T>(await openSqlite(), text, params));
  }
  return serial(async () => (await (await localDb()).query<T>(text, params)).rows);
}

export async function withTransaction<T>(fn: (query: SqlQuery) => Promise<T>): Promise<T> {
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    const client = await cache.dbPool.connect();
    try {
      await client.query("begin");
      const query: SqlQuery = async (text, params = []) => (await client.query(text, params)).rows as never[];
      const result = await fn(query);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
  if (useSqlite()) {
    return serial(async () => {
      const db = await openSqlite();
      db.exec("begin");
      try {
        const query: SqlQuery = async (text, params = []) => sqliteAll(db, text, params);
        const result = await fn(query);
        db.exec("commit");
        return result;
      } catch (error) {
        db.exec("rollback");
        throw error;
      }
    });
  }
  return serial(() =>
    localDb().then((db) =>
      db.transaction(async (tx) => {
        const query: SqlQuery = async (text, params = []) => (await tx.query<Record<string, unknown>>(text, params)).rows as never[];
        return fn(query);
      }),
    ),
  );
}

export function sqlRunner(): SqlRunner {
  return { query: sql, transaction: withTransaction };
}

async function localDb(): Promise<PGlite> {
  if (published && !buildingNow()) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return cache.dbLocal;
}

async function startLocal(): Promise<PGlite> {
  const { PGlite } = await import("@electric-sql/pglite");
  // Two processes writing one PGlite folder corrupt it, and production builds run
  // several workers, so production builds get a fresh in-memory database.
  const db = new PGlite(buildingNow() || process.env.NODE_ENV === "production" ? undefined : ".pglite");
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name),
    );
    const files = (await readdir("migrations").catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
    for (const file of files.filter((name) => !done.has(name))) {
      const migration = await readFile(`migrations/${file}`, "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [file]);
      });
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}
