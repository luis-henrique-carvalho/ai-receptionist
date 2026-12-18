import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { createPgClient } from "./index";

export async function runMigrations() {
  const client = createPgClient(1);
  try {
    await client`
      CREATE TABLE IF NOT EXISTS "__app_migrations" (
        "name" text PRIMARY KEY,
        "applied_at" timestamptz NOT NULL DEFAULT now()
      )
    `;

    const migrationsDir = path.join(process.cwd(), "src", "db", "migrations");
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const existing = await client<{ name: string }[]>`
        SELECT name FROM "__app_migrations" WHERE name = ${file}
      `;
      if (existing.length > 0) {
        continue;
      }

      const sqlContent = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      await client.begin(async (tx) => {
        await tx.unsafe(sqlContent);
        await tx`INSERT INTO "__app_migrations" ("name") VALUES (${file})`;
      });
      console.log(`Migração aplicada: ${file}`);
    }
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  runMigrations()
    .then(() => {
      console.log("Migrações concluídas com sucesso.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Erro ao executar migrações:", err);
      process.exit(1);
    });
}
