import "dotenv/config";
import { getPgClient } from "@/db";
import { resetServerEnvCache } from "@/lib/env";
import { runEvals } from "./run-evals";

type ProviderTarget = {
  label: string;
  provider: "mock" | "openai" | "google";
  model: string;
  enabled: boolean;
};

async function compareModels() {
  const targets: ProviderTarget[] = [
    {
      label: "Mock Deterministic",
      provider: "mock",
      model: "mock-deterministic-v1",
      enabled: true,
    },
    {
      label: "OpenAI (gpt-4o-mini)",
      provider: "openai",
      model: process.env.OPENAI_COMPARE_MODEL || "gpt-4o-mini",
      enabled: Boolean(process.env.OPENAI_API_KEY),
    },
    {
      label: "Google (gemini-3.8-flash)",
      provider: "google",
      model: process.env.GOOGLE_COMPARE_MODEL || "gemini-3.8-flash",
      enabled: Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY),
    },
  ];

  const activeTargets = targets.filter((t) => t.enabled);
  console.log("=== Comparativo de Modelos (AI Receptionist Evals) ===");
  console.log(
    `Provedores ativos: ${activeTargets.map((t) => `${t.label} [${t.provider}]`).join(", ")}`,
  );

  const summaryRows: Array<{
    label: string;
    passed: number;
    total: number;
    avgLatencyMs: number;
    totalTokens: number;
    totalCostUsd: number;
  }> = [];

  try {
    for (const target of activeTargets) {
      process.env.AI_PROVIDER = target.provider;
      process.env.AI_MODEL = target.model;
      resetServerEnvCache();

      const report = await runEvals({ dataset: "all", keepAlive: true });
      const total = report.results.length;
      const passed = report.results.filter((r) => r.passed).length;
      const avgLatencyMs =
        total > 0 ? Math.round(report.results.reduce((acc, r) => acc + r.latencyMs, 0) / total) : 0;
      const totalTokens = report.results.reduce((acc, r) => acc + r.tokens, 0);
      const totalCostUsd = Number(
        report.results.reduce((acc, r) => acc + r.estimatedCostUsd, 0).toFixed(6),
      );

      summaryRows.push({
        label: target.label,
        passed,
        total,
        avgLatencyMs,
        totalTokens,
        totalCostUsd,
      });
    }

    console.log("\n=== Resumo Comparativo ===");
    console.table(summaryRows);
  } finally {
    await getPgClient().end();
  }
}

if (require.main === module) {
  compareModels()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Erro ao comparar modelos:", err);
      process.exit(1);
    });
}
