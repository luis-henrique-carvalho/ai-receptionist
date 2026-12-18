import "server-only";

import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { embedMany } from "ai";
import { getServerEnv } from "@/lib/env";
import { EMBEDDING_DIMENSIONS, generateMockEmbedding } from "./rules";

export { EMBEDDING_DIMENSIONS, generateMockEmbedding };

export async function embedTexts(texts: string[]): Promise<{
  embeddings: number[][];
  modelName: string;
}> {
  if (texts.length === 0) {
    return { embeddings: [], modelName: "none" };
  }

  const env = getServerEnv();

  if (env.AI_PROVIDER === "openai" && env.OPENAI_API_KEY) {
    const openai = createOpenAI({ apiKey: env.OPENAI_API_KEY });
    const modelName = env.AI_EMBEDDING_MODEL || "text-embedding-3-small";
    const { embeddings } = await embedMany({
      model: openai.embedding(modelName),
      values: texts,
      providerOptions: {
        openai: { dimensions: EMBEDDING_DIMENSIONS },
      },
    });
    return { embeddings, modelName: `openai:${modelName}` };
  }

  if (env.AI_PROVIDER === "google" && env.GOOGLE_GENERATIVE_AI_API_KEY) {
    const google = createGoogleGenerativeAI({ apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY });
    const modelName =
      env.AI_EMBEDDING_MODEL && env.AI_EMBEDDING_MODEL !== "text-embedding-3-small"
        ? env.AI_EMBEDDING_MODEL
        : "text-embedding-004";
    const { embeddings } = await embedMany({
      model: google.textEmbeddingModel(modelName),
      values: texts,
      providerOptions: {
        google: { outputDimensionality: EMBEDDING_DIMENSIONS },
      },
    });
    return { embeddings, modelName: `google:${modelName}` };
  }

  return {
    embeddings: texts.map((text) => generateMockEmbedding(text)),
    modelName: "mock:sha256-ngram-768",
  };
}
