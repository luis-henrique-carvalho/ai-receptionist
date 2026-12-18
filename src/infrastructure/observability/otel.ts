import "server-only";
import { LangfuseSpanProcessor } from "@langfuse/otel";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { getServerEnv } from "@/lib/env";
import { getLangfuseConfig } from "./langfuse";

const globalForOtel = globalThis as unknown as {
  __otelSdkStarted?: boolean;
};

/**
 * Initializes OpenTelemetry with the Langfuse span processor when Langfuse keys are set.
 */
export function registerObservability(): void {
  if (globalForOtel.__otelSdkStarted) {
    return;
  }

  const langfuse = getLangfuseConfig();
  if (!langfuse.enabled) {
    return;
  }

  const env = getServerEnv();
  const sdk = new NodeSDK({
    serviceName: env.OTEL_SERVICE_NAME,
    spanProcessors: [
      new LangfuseSpanProcessor({
        publicKey: langfuse.publicKey,
        secretKey: langfuse.secretKey,
        baseUrl: langfuse.baseUrl,
      }),
    ],
  });

  sdk.start();
  globalForOtel.__otelSdkStarted = true;
}
