import "server-only";

import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import { getServerEnv } from "@/lib/env";

export type AIProviderName = "mock" | "openai" | "google";

export type ResolvedProviderConfig = {
  provider: AIProviderName;
  modelName: string;
  configured: boolean;
};

type ModelPricingPerMillionTokens = {
  inputUsd: number;
  outputUsd: number;
};

const MODEL_PRICING_TABLE: Record<string, ModelPricingPerMillionTokens> = {
  "mock-deterministic-v1": { inputUsd: 0, outputUsd: 0 },
  "gpt-4o-mini": { inputUsd: 0.15, outputUsd: 0.6 },
  "gpt-4.1-mini": { inputUsd: 0.4, outputUsd: 1.6 },
  "gpt-5.4-mini": { inputUsd: 0.4, outputUsd: 1.6 },
  "gemini-2.0-flash": { inputUsd: 0.1, outputUsd: 0.4 },
  "gemini-2.5-flash": { inputUsd: 0.15, outputUsd: 0.6 },
};

const DEFAULT_MODEL_PRICING: ModelPricingPerMillionTokens = {
  inputUsd: 0.15,
  outputUsd: 0.6,
};

/**
 * Resolves the active AI provider and model name from validated server environment variables.
 */
export function resolveProviderConfig(): ResolvedProviderConfig {
  const env = getServerEnv();

  if (env.AI_PROVIDER === "mock") {
    return {
      provider: "mock",
      modelName: "mock-deterministic-v1",
      configured: true,
    };
  }

  if (env.AI_PROVIDER === "openai") {
    return {
      provider: "openai",
      modelName: env.AI_MODEL,
      configured: Boolean(env.OPENAI_API_KEY),
    };
  }

  return {
    provider: "google",
    modelName: env.AI_MODEL,
    configured: Boolean(env.GOOGLE_GENERATIVE_AI_API_KEY),
  };
}

/**
 * Instantiates the Vercel AI SDK LanguageModel for live LLM providers (openai or google).
 */
export function resolveLanguageModel(): {
  provider: "openai" | "google";
  modelName: string;
  model: LanguageModel;
} {
  const env = getServerEnv();

  if (env.AI_PROVIDER === "openai") {
    if (!env.OPENAI_API_KEY) {
      throw new Error("OPENAI_API_KEY is required when AI_PROVIDER=openai.");
    }
    const openaiProvider = createOpenAI({ apiKey: env.OPENAI_API_KEY });
    return {
      provider: "openai",
      modelName: env.AI_MODEL,
      model: openaiProvider(env.AI_MODEL),
    };
  }

  if (env.AI_PROVIDER === "google") {
    if (!env.GOOGLE_GENERATIVE_AI_API_KEY) {
      throw new Error("GOOGLE_GENERATIVE_AI_API_KEY is required when AI_PROVIDER=google.");
    }
    const googleProvider = createGoogleGenerativeAI({
      apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
    });
    return {
      provider: "google",
      modelName: env.AI_MODEL,
      model: googleProvider(env.AI_MODEL),
    };
  }

  throw new Error("Cannot instantiate a live LanguageModel when AI_PROVIDER=mock.");
}

/**
 * Estimates USD cost for a turn based on model pricing and prompt/completion token counts.
 */
export function estimateTokenCostUsd(
  modelName: string,
  inputTokens: number,
  outputTokens: number,
): number {
  if (inputTokens <= 0 && outputTokens <= 0) {
    return 0;
  }

  const normalizedModel = modelName.trim().toLowerCase();
  const pricing = MODEL_PRICING_TABLE[normalizedModel] ?? DEFAULT_MODEL_PRICING;

  const inputCost = (Math.max(0, inputTokens) / 1_000_000) * pricing.inputUsd;
  const outputCost = (Math.max(0, outputTokens) / 1_000_000) * pricing.outputUsd;
  return Number((inputCost + outputCost).toFixed(6));
}

/**
 * Resolves the reference current instant from an explicit override, DEMO_REFERENCE_NOW, or Date.now().
 */
export function resolveReferenceNow(explicitNow?: Date): Date {
  if (explicitNow && Number.isFinite(explicitNow.getTime())) {
    return explicitNow;
  }

  const env = getServerEnv();
  const rawDemoNow = env.DEMO_REFERENCE_NOW || process.env.DEMO_REFERENCE_NOW || "";
  if (rawDemoNow) {
    const parsed = new Date(rawDemoNow);
    if (Number.isFinite(parsed.getTime())) {
      return parsed;
    }
  }

  return new Date();
}
