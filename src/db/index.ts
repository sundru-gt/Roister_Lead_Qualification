import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  pgPool?: Pool;
  dbOverride?: Database;
};

function normalizeConnectionString(raw: string): string {
  try {
    const url = new URL(raw);
    if (
      url.searchParams.get("sslmode") === "require" &&
      !url.searchParams.has("uselibpqcompat")
    ) {
      url.searchParams.set("sslmode", "verify-full");
    }
    return url.toString();
  } catch {
    return raw;
  }
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not set");
  }
  return new Pool({
    connectionString: normalizeConnectionString(connectionString),
    max: 5,
  });
}

export function getDb(): Database {
  if (globalForDb.dbOverride) {
    return globalForDb.dbOverride;
  }
  if (!globalForDb.pgPool) {
    globalForDb.pgPool = createPool();
  }
  return drizzle(globalForDb.pgPool, { schema });
}

export function setDbForTesting(db: Database | undefined): void {
  globalForDb.dbOverride = db;
}
