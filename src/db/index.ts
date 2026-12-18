import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

const DEFAULT_DATABASE_URL =
  "postgresql://postgres:postgres_demo_password@localhost:5440/ai_receptionist";

export function getDatabaseUrl(): string {
  return process.env.DATABASE_URL || DEFAULT_DATABASE_URL;
}

const globalForDb = globalThis as unknown as {
  __pgClient?: ReturnType<typeof postgres>;
  __drizzleDb?: PostgresJsDatabase<typeof schema>;
};

export function createPgClient(max = 10) {
  return postgres(getDatabaseUrl(), { max });
}

export function getPgClient() {
  if (!globalForDb.__pgClient) {
    globalForDb.__pgClient = createPgClient(10);
  }
  return globalForDb.__pgClient;
}

export const db: PostgresJsDatabase<typeof schema> = (() => {
  if (!globalForDb.__drizzleDb) {
    globalForDb.__drizzleDb = drizzle(getPgClient(), { schema });
  }
  return globalForDb.__drizzleDb;
})();

export type Database = PostgresJsDatabase<typeof schema>;
export * from "./schema";
