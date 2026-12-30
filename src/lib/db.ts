import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";

type QueryResult<T> = { rows: T[] };

type DbClient = {
  query: <T>(text: string, params?: unknown[]) => Promise<QueryResult<T>>;
  exec: (text: string) => Promise<void>;
};

const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbLocal?: Promise<PGlite>;
  dbReady?: Promise<void>;
};

async function getPool(): Promise<pg.Pool> {
  cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
  cache.dbReady ??= migratePostgres(cache.dbPool).catch((error: unknown) => {
    cache.dbReady = undefined;
    throw error;
  });
  await cache.dbReady;
  return cache.dbPool;
}

async function migratePostgres(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("select pg_advisory_lock(7272741)");
    await applyMigrations({
      exec: (text) => client.query(text),
      query: (text, params) => client.query(text, params),
    });
  } finally {
    await client.query("select pg_advisory_unlock(7272741)").catch(() => undefined);
    client.release();
  }
}

function migrationsDir() {
  return path.join(process.cwd(), "migrations");
}

async function applyMigrations(client: {
  exec: (sql: string) => Promise<unknown>;
  query: (sql: string, params?: unknown[]) => Promise<{ rows: { name: string }[] }>;
}) {
  await client.exec("create table if not exists schema_migrations (name text primary key)");
  const done = new Set(
    (await client.query("select name from schema_migrations")).rows.map((r) => r.name),
  );
  const files = (await readdir(migrationsDir()).catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files.filter((f) => !done.has(f))) {
    const migration = await readFile(path.join(migrationsDir(), file), "utf8");
    await client.exec(migration);
    await client.query("insert into schema_migrations (name) values ($1)", [file]);
  }
}

async function startLocal(): Promise<PGlite> {
  const dataDir =
    process.env.PGLITE_DATA_DIR?.trim() ||
    (process.env.NODE_ENV === "production" || process.env.VITEST
      ? undefined
      : ".pglite");
  const db = new PGlite(dataDir);
  try {
    await applyMigrations({
      exec: (sql) => db.exec(sql),
      query: (sql, params) => db.query(sql, params),
    });
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}

async function getLocal(): Promise<PGlite> {
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return cache.dbLocal;
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    return (await (await getPool()).query(text, params)).rows as T[];
  }
  const building =
    process.env.npm_lifecycle_event === "build" ||
    process.env.NEXT_PHASE === "phase-production-build";
  if (published && !building) {
    throw new Error(
      "DATABASE_URL is not set: declare the database in cursor-app.json and publish again",
    );
  }
  return (await (await getLocal()).query<T>(text, params)).rows;
}

export async function execSql(text: string): Promise<void> {
  if (databaseUrl !== "") {
    await (await getPool()).query(text);
    return;
  }
  await (await getLocal()).exec(text);
}

export async function withTransaction<T>(fn: (q: typeof sql) => Promise<T>): Promise<T> {
  if (databaseUrl !== "") {
    const client = await (await getPool()).connect();
    try {
      await client.query("begin");
      const q = (async <R = Record<string, unknown>>(text: string, params: unknown[] = []) =>
        (await client.query(text, params)).rows as R[]) as typeof sql;
      const result = await fn(q);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }
  const db = await getLocal();
  return db.transaction(async (tx) => {
    const q = (async <R = Record<string, unknown>>(text: string, params: unknown[] = []) =>
      (await tx.query<R>(text, params)).rows) as typeof sql;
    return fn(q);
  });
}

export async function resetLocalDbForTests(): Promise<void> {
  if (cache.dbLocal) {
    const db = await cache.dbLocal.catch(() => null);
    await db?.close().catch(() => undefined);
  }
  cache.dbLocal = undefined;
  cache.dbReady = undefined;
}

export type { DbClient };
