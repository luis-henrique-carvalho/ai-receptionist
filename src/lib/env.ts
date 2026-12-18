import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgresql://postgres:postgres_demo_password@localhost:5440/ai_receptionist"),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32)
    .default("dev-only-better-auth-secret-min-32-chars!!"),
  BETTER_AUTH_URL: z.string().url().default("http://localhost:3005"),
  VISITOR_SESSION_SECRET: z
    .string()
    .min(32)
    .default("dev-only-visitor-session-secret-32-chars!"),
  AI_PROVIDER: z.enum(["mock", "openai", "google"]).default("mock"),
  AI_MODEL: z.string().min(1).default("gpt-4o-mini"),
  OPENAI_API_KEY: z.string().optional().default(""),
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional().default(""),
  DEMO_REFERENCE_NOW: z.string().optional().default(""),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

/**
 * Validates and caches server-side environment variables.
 */
export function getServerEnv(): ServerEnv {
  if (!cachedEnv) {
    cachedEnv = serverEnvSchema.parse({
      DATABASE_URL: process.env.DATABASE_URL || undefined,
      BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET || undefined,
      BETTER_AUTH_URL: process.env.BETTER_AUTH_URL || undefined,
      VISITOR_SESSION_SECRET: process.env.VISITOR_SESSION_SECRET || undefined,
      AI_PROVIDER: process.env.AI_PROVIDER || undefined,
      AI_MODEL: process.env.AI_MODEL || undefined,
      OPENAI_API_KEY: process.env.OPENAI_API_KEY || undefined,
      GOOGLE_GENERATIVE_AI_API_KEY: process.env.GOOGLE_GENERATIVE_AI_API_KEY || undefined,
      DEMO_REFERENCE_NOW: process.env.DEMO_REFERENCE_NOW || undefined,
    });
  }
  return cachedEnv;
}
