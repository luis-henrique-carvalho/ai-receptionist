import "server-only";

import { randomUUID } from "node:crypto";
import { generateText, stepCountIs } from "ai";
import type { RastroTurno } from "@/db/schema";
import { isLangfuseEnabled } from "@/infrastructure/observability/langfuse";
import { ConversationNotFoundError, getConversation } from "@/modules/conversations/service";
import { getOrganizationById } from "@/modules/organizations/service";
import { listProfessionals } from "@/modules/professionals/service";
import { getConversationOffers } from "@/modules/scheduling/service";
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

  const [organization, conversation, services, professionals, activeOffers] = await Promise.all([
    getOrganizationById(parsed.organizationId),
    getConversation(parsed.organizationId, parsed.conversationId),
    listServices({ organizationId: parsed.organizationId, activeOnly: true }),
    listProfessionals({ organizationId: parsed.organizationId, activeOnly: true }),
    getConversationOffers(parsed.organizationId, parsed.conversationId, { activeOnly: true }),
  ]);

  if (!conversation) {
    throw new ConversationNotFoundError(parsed.conversationId);
  }

  const context = buildReceptionistContext({
    organization,
    conversation,
    services,
    professionals,
    activeOffers,
    currentMessage: parsed.message,
    referenceNow,
  });

  const toolKit = createReceptionistTools({
    organizationId: organization.id,
    conversationId: conversation.id,
    timezone: organization.timezone,
    referenceNow,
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
