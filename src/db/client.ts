import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";
import { MIGRATIONS } from "./migrations";

export type Db = ReturnType<typeof drizzlePglite<typeof schema>>;

type Handle = { db: Db; close: () => Promise<void>; kind: "pglite" | "postgres" };

/** Run all migrations through a plain executor. */
async function migrate(exec: (sql: string) => Promise<unknown>) {
  for (const stmt of MIGRATIONS) await exec(stmt);
}

/** Fresh in-memory database. Used by tests and by `DATABASE_URL`-less demos. */
export async function createMemoryDb(dataDir?: string): Promise<Handle> {
  const client = dataDir ? new PGlite(dataDir, { extensions: { vector } }) : new PGlite({ extensions: { vector } });
  await migrate((s) => client.exec(s));
  return { db: drizzlePglite(client, { schema }), close: () => client.close(), kind: "pglite" };
}

export async function createPostgresDb(url: string): Promise<Handle> {
  const pool = new Pool({ connectionString: url });
  await migrate((s) => pool.query(s));
  // Both drivers expose the same Drizzle pg-core query API; the cast keeps call sites driver-agnostic.
  const db = drizzlePg(pool, { schema }) as unknown as Db;
  return { db, close: () => pool.end(), kind: "postgres" };
}

/** DATABASE_URL, or one assembled from DB_HOST/DB_USER/DB_PASSWORD (how ECS injects a Secrets Manager secret). */
export function databaseUrl(env: Record<string, string | undefined> = process.env): string | undefined {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (env.DB_HOST && env.DB_USER && env.DB_PASSWORD) {
    const auth = `${encodeURIComponent(env.DB_USER)}:${encodeURIComponent(env.DB_PASSWORD)}`;
    return `postgres://${auth}@${env.DB_HOST}:${env.DB_PORT ?? "5432"}/${env.DB_NAME ?? "cairn"}`;
  }
  return undefined;
}

const globalForDb = globalThis as unknown as { __cairnDb?: Promise<Handle> };

/** Process-wide singleton (survives Next.js hot reloads in dev). */
export function getDb(): Promise<Handle> {
  const url = databaseUrl();
  globalForDb.__cairnDb ??= url ? createPostgresDb(url) : createMemoryDb(process.env.PGLITE_DIR ?? ".data/pglite");
  return globalForDb.__cairnDb;
}
