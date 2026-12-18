import "server-only";
import type { Database } from "@/db";

export { db, createPgClient, getPgClient, getDatabaseUrl, type Database } from "@/db";
export * from "@/db/schema";

export type DbTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type DbExecutor = Database | DbTransaction;
