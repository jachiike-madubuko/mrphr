import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbLocal?: Promise<PGlite>;
  dbReady?: Promise<void>;
};

export function connectionString(): string {
  const neon = process.env.RESUME_MORPHER_DATABASE_URL?.trim() ?? "";
  if (neon) return neon;
  const url = process.env.DATABASE_URL?.trim() ?? "";
  if (!url) return "";
  if (url.includes("neon.tech") || url.includes("neon.database")) return url;
  const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
  if (!published) return url;
  return "";
}

export function storageMode(): "neon" | "postgres" | "fallback" {
  const url = connectionString();
  if (!url) return "fallback";
  if (url.includes("neon.tech") || url.includes("neon.database") || process.env.RESUME_MORPHER_DATABASE_URL?.trim()) {
    return "neon";
  }
  return "postgres";
}

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  await ready();
  const url = connectionString();
  if (url !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: url, max: 5 });
    return (await cache.dbPool.query(text, params)).rows as T[];
  }
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return (await (await cache.dbLocal).query<T>(text, params)).rows;
}

async function ready(): Promise<void> {
  cache.dbReady ??= migrate().catch((error: unknown) => {
    cache.dbReady = undefined;
    throw error;
  });
  await cache.dbReady;
}

async function migrate(): Promise<void> {
  const url = connectionString();
  if (url !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: url, max: 5 });
    const client = await cache.dbPool.connect();
    try {
      await client.query("select pg_advisory_lock(7272741)");
      await client.query(
        "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
      );
      const done = new Set((await client.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name));
      const files = (await readdir("migrations").catch(() => [])).filter((f) => f.endsWith(".sql")).sort();
      for (const file of files.filter((f) => !done.has(f))) {
        await client.query("begin");
        try {
          await client.query(await readFile(`migrations/${file}`, "utf8"));
          await client.query("insert into schema_migrations (name) values ($1) on conflict do nothing", [file]);
          await client.query("commit");
        } catch (error) {
          await client.query("rollback");
          throw error;
        }
      }
    } finally {
      await client.query("select pg_advisory_unlock(7272741)").catch(() => undefined);
      client.release();
    }
    return;
  }
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  await cache.dbLocal;
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite();
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
    const done = new Set((await db.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name));
    const files = (await readdir("migrations").catch(() => [])).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files.filter((f) => !done.has(f))) {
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
