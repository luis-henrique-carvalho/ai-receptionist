import "server-only";

export { db, createPgClient, getPgClient, getDatabaseUrl, type Database } from "@/db";
export * from "@/db/schema";
