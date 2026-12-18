import "server-only";

import { randomUUID } from "node:crypto";
import { generateText, stepCountIs, streamText } from "ai";
import type { RastroTurno } from "@/db/schema";
import { isLangfuseEnabled } from "@/infrastructure/observability/langfuse";
import { ConversationNotFoundError, getConversation } from "@/modules/conversations/service";
import { getAIConfiguration, getOrganizationById } from "@/modules/organizations/service";
import { listProfessionals } from "@/modules/professionals/service";
import { getConversationOffers, listCustomerAppointments } from "@/modules/scheduling/service";
import { listServices } from "@/modules/services/service";
import { buildReceptionistContext } from "./context-builder";
import { runMockReceptionistTurn } from "./mock-provider";
import {
  estimateTokenCostUsd,
  resolveLanguageModel,
  resolveProviderConfig,
  resolveReferenceNow,
} from "./provider";
import {
  RunReceptionistTurnInputSchema,
  type ReceptionistTurnResult,
  type RunReceptionistTurnInput,
} from "./schemas";
import { createReceptionistTools } from "./tools";

const MAX_AI_STEPS = 5;

/**
 * Runs a single AI receptionist turn for an authorized organization and conversation,
 * recording operational trace metadata (RastroTurno) without ever creating appointments directly.
 */
export async function runReceptionistTurn(
  input: RunReceptionistTurnInput,
): Promise<ReceptionistTurnResult> {
  const parsed = RunReceptionistTurnInputSchema.parse(input);
  const turnId = randomUUID();
  const startedAtMs = performance.now();
  const referenceNow = resolveReferenceNow(parsed.referenceNow);

  const [organization, aiConfig, conversation, services, professionals, activeOffers] =
    await Promise.all([
      getOrganizationById(parsed.organizationId),
      getAIConfiguration(parsed.organizationId),
      getConversation(parsed.organizationId, parsed.conversationId),
      listServices({ organizationId: parsed.organizationId, activeOnly: true }),
      listProfessionals({ organizationId: parsed.organizationId, activeOnly: true }),
      getConversationOffers(parsed.organizationId, parsed.conversationId, { activeOnly: true }),
    ]);

  if (!conversation) {
    throw new ConversationNotFoundError(parsed.conversationId);
  }

  const activeAppointments = await listCustomerAppointments({
    organizationId: parsed.organizationId,
    conversationId: conversation.id,
    customerId: conversation.customerId ?? undefined,
    status: "confirmed",
  });

  const context = buildReceptionistContext({
    organization,
    conversation,
    services,
    professionals,
    activeOffers,
    activeAppointments,
    aiConfig,
    currentMessage: parsed.message,
    referenceNow,
  });

  const toolKit = createReceptionistTools({
    organizationId: organization.id,
    conversationId: conversation.id,
    customerId: conversation.customerId,
    timezone: organization.timezone,
    referenceNow,
    humanPauseHours: aiConfig.humanPauseHours,
  });

  const providerConfig = resolveProviderConfig();

  let reply = "";
  let modelName = providerConfig.modelName;
  let providerName: string = providerConfig.provider;
  let inputTokens = 0;
  let outputTokens = 0;

  if (providerConfig.provider === "mock") {
    const mockResult = await runMockReceptionistTurn({
      message: parsed.message,
      organization,
      conversation,
      services,
      professionals,
      activeOffers,
      referenceNow,
      tools: toolKit.tools,
    });
    reply = mockResult.reply;
  } else {
    try {
      const resolved = resolveLanguageModel();
      modelName = resolved.modelName;
      providerName = resolved.provider;

      const aiResult = await generateText({
        model: resolved.model,
        system: context.systemPrompt,
        messages: context.messages,
        tools: toolKit.tools,
        stopWhen: stepCountIs(MAX_AI_STEPS),
        providerOptions:
          resolved.provider === "google" && resolved.modelName.startsWith("gemini-3")
            ? {
                google: {
                  thinkingConfig: {
                    thinkingLevel: "low",
                  },
                },
              }
            : undefined,
        experimental_telemetry: {
          isEnabled: isLangfuseEnabled(),
          functionId: "receptionist-turn",
        },
      });

      reply = aiResult.text.trim();
      inputTokens =
        typeof aiResult.usage?.inputTokens === "number" &&
        Number.isFinite(aiResult.usage.inputTokens)
          ? aiResult.usage.inputTokens
          : 0;
      outputTokens =
        typeof aiResult.usage?.outputTokens === "number" &&
        Number.isFinite(aiResult.usage.outputTokens)
          ? aiResult.usage.outputTokens
          : 0;

      if (!reply) {
        reply =
          'Encontrei as informações atualizadas. Se alguma opção de horário apareceu abaixo, clique em "Confirmar horário" na desejada ou me diga como prefere ajustar.';
      }
    } catch (error) {
      console.error("[ai/runReceptionistTurn] LLM execution error:", error);
      reply =
        "Desculpe, tive uma instabilidade temporária ao processar sua mensagem. Pode repetir ou tentar novamente em instantes?";
    }
  }

  const latencyMs = Math.max(0, Math.round(performance.now() - startedAtMs));
  const estimatedCostUsd = estimateTokenCostUsd(modelName, inputTokens, outputTokens);

  const trace: RastroTurno = {
    turnoId: turnId,
    modelo: modelName,
    provedor: providerName,
    latenciaMs: latencyMs,
    tokensEntrada: inputTokens,
    tokensSaida: outputTokens,
    custoEstimadoUsd: estimatedCostUsd,
    ferramentas: toolKit.getToolTraces(),
    efeitoReserva: "nenhum",
  };

  return {
    reply,
    offerIds: toolKit.getCreatedOfferIds(),
    trace,
  };
}

/**
 * Streams a receptionist turn incrementally (supporting both mock and live LLM `streamText`),
 * invoking `onChunk` for each text delta and `onFinish` with the final persisted-ready result.
 */
export async function streamReceptionistTurn(
  input: RunReceptionistTurnInput,
  callbacks: {
    onChunk: (delta: string) => void | Promise<void>;
    onFinish?: (result: ReceptionistTurnResult) => void | Promise<void>;
  },
): Promise<ReceptionistTurnResult> {
  const parsed = RunReceptionistTurnInputSchema.parse(input);
  const turnId = randomUUID();
  const startedAtMs = performance.now();
  const referenceNow = resolveReferenceNow(parsed.referenceNow);

  const [organization, aiConfig, conversation, services, professionals, activeOffers] =
    await Promise.all([
      getOrganizationById(parsed.organizationId),
      getAIConfiguration(parsed.organizationId),
      getConversation(parsed.organizationId, parsed.conversationId),
      listServices({ organizationId: parsed.organizationId, activeOnly: true }),
      listProfessionals({ organizationId: parsed.organizationId, activeOnly: true }),
      getConversationOffers(parsed.organizationId, parsed.conversationId, { activeOnly: true }),
    ]);

  if (!conversation) {
    throw new ConversationNotFoundError(parsed.conversationId);
  }

  const activeAppointments = await listCustomerAppointments({
    organizationId: parsed.organizationId,
    conversationId: conversation.id,
    customerId: conversation.customerId ?? undefined,
    status: "confirmed",
  });

  const context = buildReceptionistContext({
    organization,
    conversation,
    services,
    professionals,
    activeOffers,
    activeAppointments,
    aiConfig,
    currentMessage: parsed.message,
    referenceNow,
  });

  const toolKit = createReceptionistTools({
    organizationId: organization.id,
    conversationId: conversation.id,
    customerId: conversation.customerId,
    timezone: organization.timezone,
    referenceNow,
    humanPauseHours: aiConfig.humanPauseHours,
  });

  const providerConfig = resolveProviderConfig();
  let reply = "";
  let modelName = providerConfig.modelName;
  let providerName: string = providerConfig.provider;
  let inputTokens = 0;
  let outputTokens = 0;

  if (providerConfig.provider === "mock") {
    const mockResult = await runMockReceptionistTurn({
      message: parsed.message,
      organization,
      conversation,
      services,
      professionals,
      activeOffers,
      referenceNow,
      tools: toolKit.tools,
    });
    reply = mockResult.reply;
    const words = reply.split(/(\s+)/);
    for (let i = 0; i < words.length; i += 4) {
      const piece = words.slice(i, i + 4).join("");
      if (piece) {
        await callbacks.onChunk(piece);
      }
    }
  } else {
    try {
      const resolved = resolveLanguageModel();
      modelName = resolved.modelName;
      providerName = resolved.provider;

      const result = streamText({
        model: resolved.model,
        system: context.systemPrompt,
        messages: context.messages,
        tools: toolKit.tools,
        stopWhen: stepCountIs(MAX_AI_STEPS),
        experimental_telemetry: {
          isEnabled: isLangfuseEnabled(),
          functionId: "receptionist-stream-turn",
        },
      });

      for await (const delta of result.textStream) {
        reply += delta;
        await callbacks.onChunk(delta);
      }

      const usage = await result.totalUsage;
      inputTokens =
        typeof usage?.inputTokens === "number" && Number.isFinite(usage.inputTokens)
          ? usage.inputTokens
          : 0;
      outputTokens =
        typeof usage?.outputTokens === "number" && Number.isFinite(usage.outputTokens)
          ? usage.outputTokens
          : 0;

      reply = reply.trim();
      if (!reply) {
        reply =
          'Encontrei as informações atualizadas. Se alguma opção de horário apareceu abaixo, clique em "Confirmar horário" na desejada ou me diga como prefere ajustar.';
        await callbacks.onChunk(reply);
      }
    } catch (error) {
      console.error("[ai/streamReceptionistTurn] LLM execution error:", error);
      reply =
        "Desculpe, tive uma instabilidade temporária ao processar sua mensagem. Pode repetir ou tentar novamente em instantes?";
      await callbacks.onChunk(reply);
    }
  }

  const latencyMs = Math.max(0, Math.round(performance.now() - startedAtMs));
  const estimatedCostUsd = estimateTokenCostUsd(modelName, inputTokens, outputTokens);

  const trace: RastroTurno = {
    turnoId: turnId,
    modelo: modelName,
    provedor: providerName,
    latenciaMs: latencyMs,
    tokensEntrada: inputTokens,
    tokensSaida: outputTokens,
    custoEstimadoUsd: estimatedCostUsd,
    ferramentas: toolKit.getToolTraces(),
    efeitoReserva: "nenhum",
  };

  const finalResult: ReceptionistTurnResult = {
    reply,
    offerIds: toolKit.getCreatedOfferIds(),
    trace,
  };

  if (callbacks.onFinish) {
    await callbacks.onFinish(finalResult);
  }

  return finalResult;
}
