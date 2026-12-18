import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { getServerEnv } from "@/lib/env";

/**
 * Entrypoint for repeatable AI Receptionist evaluation runs.
 */
export async function runEvals() {
  const env = getServerEnv();
  const datasetsDir = path.join(process.cwd(), "evals", "datasets");
  const files = fs.existsSync(datasetsDir)
    ? fs
        .readdirSync(datasetsDir)
        .filter((file) => file.endsWith(".json") || file.endsWith(".jsonl"))
        .sort()
    : [];

  console.log(
    JSON.stringify(
      {
        status: files.length === 0 ? "ready_no_datasets" : "ready",
        provider: env.AI_PROVIDER,
        model: env.AI_MODEL,
        datasetsCount: files.length,
        datasets: files,
      },
      null,
      2,
    ),
  );
}

if (require.main === module) {
  runEvals()
    .then(() => {
      process.exit(0);
    })
    .catch((err) => {
      console.error("Erro ao executar evals:", err);
      process.exit(1);
    });
}
