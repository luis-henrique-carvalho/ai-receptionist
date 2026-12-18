export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerObservability } = await import("@/infrastructure/observability/otel");
    registerObservability();
  }
}
