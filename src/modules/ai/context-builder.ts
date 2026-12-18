import "server-only";

import type { ModelMessage } from "ai";
import type {
  ConversationPreferences,
  ConversationWithMessagesDTO,
  MessageDTO,
} from "@/modules/conversations/schemas";
import type { OrganizationDTO } from "@/modules/organizations/schemas";
import type { ProfessionalDTO } from "@/modules/professionals/schemas";
import { addDaysToLocalDate, getLocalPartsInTimezone } from "@/modules/scheduling/rules";
import type { TimeSlotOfferDTO } from "@/modules/scheduling/schemas";
import { formatDurationMinutes, formatPriceCents } from "@/modules/services/rules";
import type { ServiceDTO } from "@/modules/services/schemas";

const PT_BR_WEEKDAYS = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
] as const;

const PT_BR_PERIOD_LABELS: Record<NonNullable<ConversationPreferences["period"]>, string> = {
  morning: "manhã",
  afternoon: "tarde",
  evening: "noite",
  any: "qualquer período",
};

function formatUpcomingCalendar(todayLocalDate: string, timezone: string): string {
  const lines: string[] = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const localDate = addDaysToLocalDate(todayLocalDate, offset);
    const [yearStr, monthStr, dayStr] = localDate.split("-");
    const probe = new Date(
      Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr), 12, 0, 0),
    );
    const dayOfWeek = getLocalPartsInTimezone(probe, timezone).dayOfWeek;
    const weekdayLabel = PT_BR_WEEKDAYS[dayOfWeek] ?? "";
    const tag = offset === 0 ? " (hoje)" : offset === 1 ? " (amanhã)" : "";
    lines.push(`- ${localDate}: ${weekdayLabel}${tag}`);
  }
  return lines.join("\n");
}

function formatPreferencesSummary(preferences: ConversationPreferences): string {
  const parts: string[] = [];
  if (preferences.serviceName || preferences.serviceId) {
    parts.push(`Serviço: ${preferences.serviceName ?? preferences.serviceId}`);
  }
  if (preferences.professionalName || preferences.professionalId) {
    parts.push(`Profissional: ${preferences.professionalName ?? preferences.professionalId}`);
  }
  if (preferences.maxBudgetCents !== undefined) {
    parts.push(`Orçamento máximo: ${formatPriceCents(preferences.maxBudgetCents)}`);
  }
  if (preferences.date) {
    parts.push(`Data: ${preferences.date}`);
  }
  if (preferences.period) {
    parts.push(`Período: ${PT_BR_PERIOD_LABELS[preferences.period]}`);
  }

  return parts.length > 0 ? parts.join(" | ") : "Nenhuma preferência definida ainda.";
}

function formatCatalogSummary(services: readonly ServiceDTO[]): string {
  if (services.length === 0) {
    return "Nenhum serviço ativo cadastrado.";
  }

  return services
    .map(
      (service) =>
        `- ${service.name} (id: ${service.id}): ${formatPriceCents(service.priceCents)}, ${formatDurationMinutes(service.durationMinutes)} — ${service.description}`,
    )
    .join("\n");
}

function formatProfessionalsSummary(professionals: readonly ProfessionalDTO[]): string {
  if (professionals.length === 0) {
    return "Nenhuma profissional ativa cadastrada.";
  }

  return professionals.map((prof) => `- ${prof.name} (id: ${prof.id})`).join("\n");
}

function formatActiveOffersSummary(offers: readonly TimeSlotOfferDTO[], timezone: string): string {
  if (offers.length === 0) {
    return "Nenhuma oferta ativa na conversa atual.";
  }

  return offers
    .map((offer) => {
      const localParts = getLocalPartsInTimezone(offer.startsAt, timezone);
      const weekday = PT_BR_WEEKDAYS[localParts.dayOfWeek] ?? "";
      return `- Oferta ${offer.id}: ${offer.serviceName} com ${offer.professionalName} em ${localParts.localDate} (${weekday}) às ${localParts.localTime} (${formatDurationMinutes(offer.presentedDurationMinutes)}, ${formatPriceCents(offer.presentedPriceCents)})`;
    })
    .join("\n");
}

/**
 * Converts recent conversation history into Vercel AI SDK ModelMessage entries,
 * ensuring the current customer message is present once at the end.
 */
export function buildTurnMessages(
  history: readonly MessageDTO[],
  currentCustomerMessage: string,
  maxHistoryMessages: number = 12,
): ModelMessage[] {
  const recent = history.slice(-maxHistoryMessages);
  const messages: ModelMessage[] = recent.map((item) => ({
    role: item.role === "customer" ? "user" : "assistant",
    content: item.content,
  }));

  const normalizedCurrent = currentCustomerMessage.trim();
  const lastMessage = messages[messages.length - 1];
  const alreadyEndsWithCurrent =
    lastMessage?.role === "user" &&
    typeof lastMessage.content === "string" &&
    lastMessage.content.trim() === normalizedCurrent;

  if (!alreadyEndsWithCurrent) {
    messages.push({
      role: "user",
      content: normalizedCurrent,
    });
  }

  return messages;
}

export type ReceptionistContext = {
  systemPrompt: string;
  messages: ModelMessage[];
  referenceLocalDate: string;
  referenceLocalTime: string;
};

/**
 * Builds the PT-BR system prompt and structured turn context for the AI receptionist.
 */
export function buildReceptionistContext(params: {
  organization: OrganizationDTO;
  conversation: ConversationWithMessagesDTO;
  services: readonly ServiceDTO[];
  professionals: readonly ProfessionalDTO[];
  activeOffers: readonly TimeSlotOfferDTO[];
  currentMessage: string;
  referenceNow: Date;
}): ReceptionistContext {
  const {
    organization,
    conversation,
    services,
    professionals,
    activeOffers,
    currentMessage,
    referenceNow,
  } = params;

  const localNow = getLocalPartsInTimezone(referenceNow, organization.timezone);
  const weekday = PT_BR_WEEKDAYS[localNow.dayOfWeek] ?? "";

  const systemPrompt = [
    `Você é a atendente virtual do estabelecimento "${organization.name}".`,
    `Responda sempre em português do Brasil (PT-BR), com tom cordial, claro e objetivo.`,
    ``,
    `## Regras obrigatórias de atendimento`,
    `1. Nunca invente serviços, preços, durações, profissionais ou horários. Utilize exclusivamente os dados reais retornados pelas ferramentas.`,
    `2. Antes de buscar disponibilidade quando a cliente informar ou alterar serviço, profissional, orçamento máximo, data ou período, chame "updatePreferences" e depois "checkAvailability".`,
    `3. Se faltarem informações básicas para buscar horários (ou se a cliente pedir apenas informações gerais), use "listServices" / "listProfessionals" e faça uma pergunta objetiva.`,
    `4. Sempre que precisar verificar preços do catálogo ou conferir alternativas dentro de um orçamento (inclusive se "checkAvailability" retornar zero ofertas), chame "listServices" antes de responder. Se não houver opções disponíveis, informe com clareza e sugira alternativas reais retornadas pela ferramenta (como o serviço mais acessível), sem fabricar vagas.`,
    `5. Você NÃO confirma nem cria reservas diretamente. Se a cliente tentar confirmar por texto (ex.: "quero esse", "pode confirmar", "fechado"), oriente-a educadamente a clicar no botão "Confirmar horário" no card da opção desejada (ou esclarecer qual opção prefere se houver mais de uma).`,
    `6. Ao listar horários encontrados, informe serviço, profissional, data, horário de início, duração e preço em R$.`,
    ``,
    `## Contexto atual do turno`,
    `- Fuso horário do estabelecimento: ${organization.timezone}`,
    `- Data e hora de referência: ${localNow.localDate} (${weekday}) às ${localNow.localTime}`,
    `- Versão atual da conversa: ${conversation.version}`,
    `- Preferências registradas: ${formatPreferencesSummary(conversation.preferences)}`,
    ``,
    `## Próximos 7 dias (para resolver datas relativas)`,
    formatUpcomingCalendar(localNow.localDate, organization.timezone),
    ``,
    `## Catálogo ativo do estabelecimento`,
    formatCatalogSummary(services),
    ``,
    `## Profissionais ativas`,
    formatProfessionalsSummary(professionals),
    ``,
    `## Ofertas ativas no momento`,
    formatActiveOffersSummary(activeOffers, organization.timezone),
  ].join("\n");

  const messages = buildTurnMessages(conversation.messages, currentMessage);

  return {
    systemPrompt,
    messages,
    referenceLocalDate: localNow.localDate,
    referenceLocalTime: localNow.localTime,
  };
}
