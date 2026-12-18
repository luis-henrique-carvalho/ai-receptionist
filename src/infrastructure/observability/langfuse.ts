import "server-only";
import { getServerEnv } from "@/lib/env";

/**
 * Returns whether Langfuse telemetry export is configured via environment keys.
 */
export function isLangfuseEnabled(): boolean {
  const env = getServerEnv();
  return Boolean(env.LANGFUSE_PUBLIC_KEY && env.LANGFUSE_SECRET_KEY);
}

/**
 * Returns Langfuse connection options derived from validated server environment variables.
 */
export function getLangfuseConfig() {
  const env = getServerEnv();
  return {
    enabled: isLangfuseEnabled(),
    publicKey: env.LANGFUSE_PUBLIC_KEY,
    secretKey: env.LANGFUSE_SECRET_KEY,
    baseUrl: env.LANGFUSE_BASE_URL,
  };
}
