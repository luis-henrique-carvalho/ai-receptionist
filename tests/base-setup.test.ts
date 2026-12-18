import "dotenv/config";
import { afterAll, describe, expect, it } from "vitest";
import { createPgClient } from "@/db";
import { getServerEnv } from "@/lib/env";

describe("base setup", () => {
  const client = createPgClient(1);

  afterAll(async () => {
    await client.end();
  });

  it("carrega variaveis de ambiente com configuracao valida", () => {
    const env = getServerEnv();
    expect(env.DATABASE_URL).toContain("postgresql://");
    expect(env.BETTER_AUTH_URL).toContain("http");
    expect(["mock", "openai", "google"]).toContain(env.AI_PROVIDER);
  });

  it("conecta ao PostgreSQL com extensoes pgcrypto, btree_gist e vector e tabelas migradas", async () => {
    const extensions = await client<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname IN ('pgcrypto', 'btree_gist', 'vector')
    `;
    const names = extensions.map((row) => row.extname).sort();
    expect(names).toEqual(["btree_gist", "pgcrypto", "vector"]);

    const tables = await client<{ tablename: string }[]>`
      SELECT tablename
      FROM pg_tables
      WHERE schemaname = 'public'
      ORDER BY tablename
    `;
    const tableNames = tables.map((row) => row.tablename);
    expect(tableNames).toEqual(
      expect.arrayContaining([
        "user",
        "session",
        "account",
        "verification",
        "estabelecimentos",
        "vinculos_estabelecimento",
        "servicos",
        "profissionais",
        "profissionais_servicos",
        "disponibilidades_profissional",
        "conversas",
        "mensagens",
        "ofertas_horario",
        "reservas",
      ]),
    );
  });
});
