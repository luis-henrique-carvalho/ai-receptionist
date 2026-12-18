import "server-only";

import { randomUUID } from "node:crypto";
import type { ToolExecutionOptions } from "ai";
import type {
  ConversationPreferencesPatch,
  ConversationWithMessagesDTO,
  TimePeriodPreference,
} from "@/modules/conversations/schemas";
import type { OrganizationDTO } from "@/modules/organizations/schemas";
import type { ProfessionalDTO } from "@/modules/professionals/schemas";
import { addDaysToLocalDate, getLocalPartsInTimezone } from "@/modules/scheduling/rules";
import type { TimeSlotOfferDTO } from "@/modules/scheduling/schemas";
import { formatPriceCents, normalizeSearchText } from "@/modules/services/rules";
import type { ServiceDTO } from "@/modules/services/schemas";
import type { ReceptionistToolSet } from "./tools";

const PT_BR_WEEKDAYS_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;

const PT_BR_WEEKDAY_KEYWORDS: ReadonlyArray<{ keyword: string; dayOfWeek: number }> = [
  { keyword: "domingo", dayOfWeek: 0 },
  { keyword: "segunda", dayOfWeek: 1 },
  { keyword: "terca", dayOfWeek: 2 },
  { keyword: "quarta", dayOfWeek: 3 },
  { keyword: "quinta", dayOfWeek: 4 },
  { keyword: "sexta", dayOfWeek: 5 },
  { keyword: "sabado", dayOfWeek: 6 },
];

export type ParsedCustomerIntent = {
  matchedService?: ServiceDTO;
  clearService: boolean;
  matchedProfessional?: ProfessionalDTO;
  clearProfessional: boolean;
  maxBudgetCents?: number;
  clearBudget: boolean;
  date?: string;
  clearDate: boolean;
  period?: TimePeriodPreference;
  asksCatalog: boolean;
  asksProfessionals: boolean;
  requestsAvailability: boolean;
  confirmationAttempt: boolean;
  greetingOnly: boolean;
};

function toolExecOptions(): ToolExecutionOptions<Record<string, never>> {
  return {
    toolCallId: `mock_${randomUUID()}`,
    messages: [],
    context: {},
  };
}

async function resolveToolResult<T>(result: AsyncIterable<T> | PromiseLike<T> | T): Promise<T> {
  const value = await result;
  if (value !== null && typeof value === "object" && Symbol.asyncIterator in value) {
    throw new Error("Streaming tool results are not supported by mock provider.");
  }
  return value;
}

function parseBudgetCents(normalized: string): number | undefined {
  const patterns = [
    /(?:ate|maximo|no maximo|orcamento(?:\s+maximo)?(?:\s+de)?|por\s+no\s+maximo)\s*(?:de\s*)?(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)/,
    /r\$\s*(\d+(?:[.,]\d{1,2})?)/,
    /(\d+(?:[.,]\d{1,2})?)\s*reais/,
  ];

  for (const pattern of patterns) {
    const match = pattern.exec(normalized);
    if (match?.[1]) {
      const numeric = Number(match[1].replace(",", "."));
      if (Number.isFinite(numeric) && numeric >= 0) {
        return Math.round(numeric * 100);
      }
    }
  }

  return undefined;
}

function parseDateFromMessage(
  normalized: string,
  referenceNow: Date,
  timezone: string,
): { date?: string; clearDate: boolean } {
  if (/\b(qualquer dia|outro dia)\b/.test(normalized)) {
    return { clearDate: true };
  }

  const isoMatch = /\b(\d{4}-\d{2}-\d{2})\b/.exec(normalized);
  if (isoMatch?.[1]) {
    return { date: isoMatch[1], clearDate: false };
  }

  const localNow = getLocalPartsInTimezone(referenceNow, timezone);

  const brDateMatch = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/.exec(normalized);
  if (brDateMatch?.[1] && brDateMatch[2]) {
    const day = Number(brDateMatch[1]);
    const month = Number(brDateMatch[2]);
    const year = brDateMatch[3] ? Number(brDateMatch[3]) : localNow.year;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const formatted = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      return { date: formatted, clearDate: false };
    }
  }

  if (/\bhoje\b/.test(normalized)) {
    return { date: localNow.localDate, clearDate: false };
  }

  if (/\bamanha\b/.test(normalized)) {
    return { date: addDaysToLocalDate(localNow.localDate, 1), clearDate: false };
  }

  for (const entry of PT_BR_WEEKDAY_KEYWORDS) {
    const regex = new RegExp(`\\b${entry.keyword}(?:-feira)?\\b`);
    if (regex.test(normalized)) {
      let diff = (entry.dayOfWeek - localNow.dayOfWeek + 7) % 7;
      if (diff === 0 && /\bproxima\b/.test(normalized)) {
        diff = 7;
      }
      return {
        date: addDaysToLocalDate(localNow.localDate, diff),
        clearDate: false,
      };
    }
  }

  return { clearDate: false };
}

function parsePeriodFromMessage(normalized: string): TimePeriodPreference | undefined {
  if (/\b(qualquer horario|qualquer periodo|o dia todo)\b/.test(normalized)) {
    return "any";
  }
  if (/\b(manha|de manha|pela manha)\b/.test(normalized)) {
    return "morning";
  }
  if (/\b(tarde|de tarde|a tarde)\b/.test(normalized)) {
    return "afternoon";
  }
  if (/\b(noite|de noite|a noite)\b/.test(normalized)) {
    return "evening";
  }
  return undefined;
}

function matchServiceFromMessage(
  normalized: string,
  services: readonly ServiceDTO[],
): { matchedService?: ServiceDTO; clearService: boolean } {
  if (/\b(qualquer servico|outro servico|ver todos os servicos)\b/.test(normalized)) {
    return { clearService: true };
  }

  const byNameLength = [...services].sort(
    (a, b) => normalizeSearchText(b.name).length - normalizeSearchText(a.name).length,
  );

  for (const service of byNameLength) {
    const normalizedName = normalizeSearchText(service.name);
    if (normalized.includes(normalizedName)) {
      return { matchedService: service, clearService: false };
    }
  }

  if (/\bgel\b/.test(normalized)) {
    const gelService = services.find((s) => normalizeSearchText(s.name).includes("gel"));
    if (gelService) {
      return { matchedService: gelService, clearService: false };
    }
  }

  if (/\btradicional\b/.test(normalized)) {
    const tradService = services.find((s) => normalizeSearchText(s.name).includes("tradicional"));
    if (tradService) {
      return { matchedService: tradService, clearService: false };
    }
  }

  if (/\b(spa|pedicure|pes)\b/.test(normalized)) {
    const spaService = services.find((s) => {
      const name = normalizeSearchText(s.name);
      return name.includes("spa") || name.includes("pes") || name.includes("pedicure");
    });
    if (spaService) {
      return { matchedService: spaService, clearService: false };
    }
  }

  if (/\b(corte|cabelo|barba)\b/.test(normalized)) {
    const hairService = services.find((s) => normalizeSearchText(s.name).includes("corte"));
    if (hairService) {
      return { matchedService: hairService, clearService: false };
    }
  }

  // Generic nail request ("fazer as unhas") without specifying gel/traditional
  if (/\b(unha|unhas|manicure)\b/.test(normalized)) {
    return { clearService: true };
  }

  return { clearService: false };
}

function matchProfessionalFromMessage(
  normalized: string,
  professionals: readonly ProfessionalDTO[],
): { matchedProfessional?: ProfessionalDTO; clearProfessional: boolean } {
  if (/\b(qualquer profissional|tanto faz|outra profissional)\b/.test(normalized)) {
    return { clearProfessional: true };
  }

  for (const prof of professionals) {
    const normalizedFull = normalizeSearchText(prof.name);
    const firstName = normalizedFull.split(" ")[0] ?? normalizedFull;
    const firstNameRegex = new RegExp(`\\b${firstName}\\b`);

    if (normalized.includes(normalizedFull) || firstNameRegex.test(normalized)) {
      return { matchedProfessional: prof, clearProfessional: false };
    }
  }

  return { clearProfessional: false };
}

/**
 * Deterministically extracts scheduling preferences and intents from a PT-BR customer message.
 */
export function interpretCustomerMessage(params: {
  message: string;
  services: readonly ServiceDTO[];
  professionals: readonly ProfessionalDTO[];
  referenceNow: Date;
  timezone: string;
}): ParsedCustomerIntent {
  const normalized = normalizeSearchText(params.message);

  const { matchedService, clearService } = matchServiceFromMessage(normalized, params.services);
  const { matchedProfessional, clearProfessional } = matchProfessionalFromMessage(
    normalized,
    params.professionals,
  );
  const maxBudgetCents = parseBudgetCents(normalized);
  const clearBudget = /\b(sem limite|qualquer valor|sem orcamento)\b/.test(normalized);
  const { date, clearDate } = parseDateFromMessage(
    normalized,
    params.referenceNow,
    params.timezone,
  );
  const period = parsePeriodFromMessage(normalized);

  const hasSchedulingCriteria = Boolean(
    matchedService ||
    clearService ||
    matchedProfessional ||
    clearProfessional ||
    maxBudgetCents !== undefined ||
    clearBudget ||
    date ||
    clearDate ||
    period,
  );

  const asksCatalog =
    /\b(servicos|catalogo|precos|valores|quanto custa|o que voces fazem|opcoes de servico)\b/.test(
      normalized,
    );
  const asksProfessionals = /\b(profissionais|quem atende|equipe|manicures)\b/.test(normalized);
  const requestsAvailability =
    /\b(horario|horarios|vaga|vagas|agenda|disponivel|disponibilidade|agendar|marcar|quero fazer)\b/.test(
      normalized,
    );

  const looksLikeConfirmation =
    /\b(quero esse|quero essa|pode confirmar|confirma|confirmar|fechado|pode marcar|reservar|agendar esse|esse mesmo|essa mesma|sim)\b/.test(
      normalized,
    );
  const confirmationAttempt = looksLikeConfirmation && !hasSchedulingCriteria;

  const greetingOnly =
    !hasSchedulingCriteria &&
    !asksCatalog &&
    !asksProfessionals &&
    !requestsAvailability &&
    !confirmationAttempt &&
    /\b(oi|ola|bom dia|boa tarde|boa noite|tudo bem|alo)\b/.test(normalized);

  return {
    matchedService,
    clearService,
    matchedProfessional,
    clearProfessional,
    maxBudgetCents,
    clearBudget,
    date,
    clearDate,
    period,
    asksCatalog,
    asksProfessionals,
    requestsAvailability,
    confirmationAttempt,
    greetingOnly,
  };
}

function formatOfferLine(
  offer: {
    serviceName: string;
    professionalName: string;
    localDate: string;
    localTime: string;
    durationFormatted: string;
    priceFormatted: string;
  },
  timezone: string,
): string {
  const [year, month, day] = offer.localDate.split("-");
  const probe = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), 12, 0, 0));
  const weekday = PT_BR_WEEKDAYS_SHORT[getLocalPartsInTimezone(probe, timezone).dayOfWeek] ?? "";
  return `• ${offer.serviceName} com ${offer.professionalName} — ${weekday}, ${day}/${month} às ${offer.localTime} (${offer.durationFormatted} · ${offer.priceFormatted})`;
}

/**
 * Executes a deterministic PT-BR receptionist turn using the real scoped tools against PostgreSQL.
 */
export async function runMockReceptionistTurn(params: {
  message: string;
  organization: OrganizationDTO;
  conversation: ConversationWithMessagesDTO;
  services: readonly ServiceDTO[];
  professionals: readonly ProfessionalDTO[];
  activeOffers: readonly TimeSlotOfferDTO[];
  referenceNow: Date;
  tools: ReceptionistToolSet;
}): Promise<{ reply: string }> {
  const {
    message,
    organization,
    conversation,
    services,
    professionals,
    activeOffers,
    referenceNow,
    tools,
  } = params;

  const intent = interpretCustomerMessage({
    message,
    services,
    professionals,
    referenceNow,
    timezone: organization.timezone,
  });

  const normalized = normalizeSearchText(message);

  // 0a) Human handoff request
  if (
    /\b(falar com humano|atendente humano|atendente real|falar com pessoa|falar com alguem|transferir|reclamacao|reclamar)\b/.test(
      normalized,
    )
  ) {
    await resolveToolResult(
      tools.transferToHuman.execute(
        { reason: "Solicitação direta de atendimento humano pela cliente." },
        toolExecOptions(),
      ),
    );
    return {
      reply:
        "Claro! Já transferi seu atendimento para nossa equipe humana. Em breve uma pessoa da equipe responderá por aqui.",
    };
  }

  // 0b) Knowledge base / FAQ / policy / care questions
  if (
    /\b(politica|cancelamento|cuidados|pre atendimento|pos atendimento|pagamento|pix|cartao|estacionamento|chegar|atraso|hidratante|oleoso|regras)\b/.test(
      normalized,
    ) &&
    !intent.date &&
    !intent.requestsAvailability
  ) {
    const rag = await resolveToolResult(
      tools.searchKnowledgeBase.execute({ query: message, limit: 3 }, toolExecOptions()),
    );
    if (rag.hits.length > 0) {
      const top = rag.hits[0]!;
      return {
        reply: `Sobre "${top.title}": ${top.content}`,
      };
    }
    return {
      reply:
        "Não encontrei uma orientação específica sobre isso na nossa base de conhecimento. Posso transferir você para nossa equipe humana ou ajudar com agendamentos?",
    };
  }

  // 0c) Appointments / cancel / reschedule inquiry
  if (
    /\b(minhas reservas|meus agendamentos|cancelar|remarcar|reagendar|desmarcar)\b/.test(normalized)
  ) {
    const appts = await resolveToolResult(
      tools.listMyAppointments.execute({ status: "confirmed" }, toolExecOptions()),
    );
    if (appts.appointments.length === 0) {
      return {
        reply:
          "Não encontrei nenhuma reserva confirmada nesta conversa. Se quiser fazer um novo agendamento, me diga qual serviço e dia prefere.",
      };
    }
    const listText = appts.appointments
      .map(
        (a) =>
          `• ${a.serviceName} com ${a.professionalName} em ${a.localDate} às ${a.localTime} (${a.priceFormatted})`,
      )
      .join("\n");
    return {
      reply: `Encontrei sua(s) reserva(s) confirmada(s):\n${listText}\n\nPara cancelar ou remarcar com segurança, utilize os botões "Cancelar" ou "Remarcar" no card da reserva abaixo.`,
    };
  }

  // 0d) Service details inquiry when a service is mentioned without date/period
  if (
    intent.matchedService &&
    /\b(detalhes|como funciona|inclui|o que vem|duracao|quanto tempo|sobre)\b/.test(normalized) &&
    !intent.date &&
    !intent.period &&
    !intent.requestsAvailability
  ) {
    const details = await resolveToolResult(
      tools.getServiceDetails.execute({ serviceId: intent.matchedService.id }, toolExecOptions()),
    );
    if (details.found && details.service) {
      const profs =
        details.professionals.length > 0
          ? ` Profissionais habilitadas: ${details.professionals.map((p) => p.name).join(", ")}.`
          : "";
      return {
        reply: `${details.service.name}: ${details.service.description} Valor: ${details.service.priceFormatted}, duração de ${details.service.durationFormatted}.${profs}`,
      };
    }
  }

  // 1) Explicit guard against ambiguous / textual confirmation attempts.
  if (intent.confirmationAttempt) {
    if (activeOffers.length === 0) {
      return {
        reply:
          "Ainda não tenho nenhuma opção de horário ativa para confirmar. Me diga qual serviço, dia ou período você prefere para eu buscar horários disponíveis.",
      };
    }

    if (activeOffers.length === 1) {
      const only = activeOffers[0]!;
      const localParts = getLocalPartsInTimezone(only.startsAt, organization.timezone);
      return {
        reply: `Para confirmar a reserva de ${only.serviceName} com ${only.professionalName} em ${localParts.localDate} às ${localParts.localTime} (${formatPriceCents(only.presentedPriceCents)}), clique no botão "Confirmar horário" no card da opção abaixo.`,
      };
    }

    return {
      reply:
        'Para garantir sua reserva com segurança, escolha exatamente a opção desejada nos cards abaixo e clique no botão "Confirmar horário".',
    };
  }

  // 2) Always consult catalog when greeting, catalog inquiry, or budget/service change occurs.
  const catalogResult = await resolveToolResult(
    tools.listServices.execute(
      {
        maxBudgetCents: intent.maxBudgetCents,
      },
      toolExecOptions(),
    ),
  );

  // 3) Handle pure greeting or catalog/professionals inquiry without scheduling criteria.
  if (
    intent.greetingOnly ||
    ((intent.asksCatalog || intent.asksProfessionals) &&
      !intent.date &&
      !intent.period &&
      !intent.matchedService &&
      intent.maxBudgetCents === undefined &&
      !intent.requestsAvailability)
  ) {
    const professionalsResult = intent.asksProfessionals
      ? await resolveToolResult(tools.listProfessionals.execute({}, toolExecOptions()))
      : null;

    const servicesLines = catalogResult.services.map(
      (s) => `• ${s.name} — ${s.priceFormatted} (${s.durationFormatted})`,
    );

    const profLine = professionalsResult
      ? `\n\nProfissionais ativas: ${professionalsResult.professionals.map((p) => p.name).join(", ")}.`
      : "";

    return {
      reply: `Olá! Bem-vinda ao ${organization.name}. Confira nossos serviços disponíveis:\n${servicesLines.join("\n")}${profLine}\n\nQual serviço, dia da semana ou período você prefere? Se quiser, pode informar também um orçamento máximo.`,
    };
  }

  // 4) Build preference patch if the message introduced or changed criteria.
  const patch: ConversationPreferencesPatch = {};
  let hasPatch = false;

  if (intent.matchedService) {
    if (conversation.preferences.serviceId !== intent.matchedService.id) {
      patch.serviceId = intent.matchedService.id;
      patch.serviceName = intent.matchedService.name;
      hasPatch = true;
    }
  } else if (intent.clearService && conversation.preferences.serviceId) {
    patch.serviceId = null;
    patch.serviceName = null;
    hasPatch = true;
  }

  if (intent.matchedProfessional) {
    if (conversation.preferences.professionalId !== intent.matchedProfessional.id) {
      patch.professionalId = intent.matchedProfessional.id;
      patch.professionalName = intent.matchedProfessional.name;
      hasPatch = true;
    }
  } else if (intent.clearProfessional && conversation.preferences.professionalId) {
    patch.professionalId = null;
    patch.professionalName = null;
    hasPatch = true;
  }

  // If the customer switched service without naming a professional, drop incompatible previous professional.
  if (
    intent.matchedService &&
    !intent.matchedProfessional &&
    !intent.clearProfessional &&
    conversation.preferences.professionalId
  ) {
    const eligibleForService = await resolveToolResult(
      tools.listProfessionals.execute({ serviceId: intent.matchedService.id }, toolExecOptions()),
    );
    const stillEligible = eligibleForService.professionals.some(
      (prof) => prof.id === conversation.preferences.professionalId,
    );
    if (!stillEligible) {
      patch.professionalId = null;
      patch.professionalName = null;
      hasPatch = true;
    }
  }

  if (intent.maxBudgetCents !== undefined) {
    if (conversation.preferences.maxBudgetCents !== intent.maxBudgetCents) {
      patch.maxBudgetCents = intent.maxBudgetCents;
      hasPatch = true;
    }
  } else if (intent.clearBudget && conversation.preferences.maxBudgetCents !== undefined) {
    patch.maxBudgetCents = null;
    hasPatch = true;
  }

  if (intent.date) {
    if (conversation.preferences.date !== intent.date) {
      patch.date = intent.date;
      hasPatch = true;
    }
  } else if (intent.clearDate && conversation.preferences.date) {
    patch.date = null;
    hasPatch = true;
  }

  if (intent.period) {
    if (conversation.preferences.period !== intent.period) {
      patch.period = intent.period;
      hasPatch = true;
    }
  }

  let effectivePreferences = conversation.preferences;
  let invalidatedOffersCount = 0;

  if (hasPatch) {
    const updated = await resolveToolResult(
      tools.updatePreferences.execute(
        {
          ...patch,
          mode: "merge",
        },
        toolExecOptions(),
      ),
    );
    effectivePreferences = updated.preferences;
    invalidatedOffersCount = updated.invalidatedOffersCount;
  }

  const hasAnySearchPreference = Boolean(
    effectivePreferences.serviceId ||
    effectivePreferences.professionalId ||
    effectivePreferences.maxBudgetCents !== undefined ||
    effectivePreferences.date ||
    effectivePreferences.period,
  );

  if (!hasAnySearchPreference && !intent.requestsAvailability) {
    const allCatalog = await resolveToolResult(tools.listServices.execute({}, toolExecOptions()));
    const servicesLines = allCatalog.services.map(
      (s) => `• ${s.name} — ${s.priceFormatted} (${s.durationFormatted})`,
    );
    return {
      reply: `Posso ajudar com seu agendamento! Estes são nossos serviços:\n${servicesLines.join("\n")}\n\nMe conte qual serviço, dia e período você gostaria (e se tem preferência de orçamento ou profissional).`,
    };
  }

  // 5) Query real availability and persist new offers bound to the latest conversation version.
  const availabilityResult = await resolveToolResult(
    tools.checkAvailability.execute(
      {
        serviceId: effectivePreferences.serviceId,
        professionalId: effectivePreferences.professionalId,
        maxBudgetCents: effectivePreferences.maxBudgetCents,
        date: effectivePreferences.date,
        period: effectivePreferences.period,
        maxOffers: 6,
      },
      toolExecOptions(),
    ),
  );

  if (!availabilityResult.ok) {
    if (availabilityResult.errorCode === "PROFESSIONAL_NOT_ELIGIBLE") {
      const eligibleProfs = effectivePreferences.serviceId
        ? await resolveToolResult(
            tools.listProfessionals.execute(
              { serviceId: effectivePreferences.serviceId },
              toolExecOptions(),
            ),
          )
        : null;
      const suggestion =
        eligibleProfs && eligibleProfs.professionals.length > 0
          ? ` Para este serviço, atendemos com: ${eligibleProfs.professionals.map((p) => p.name).join(", ")}.`
          : "";
      return {
        reply: `A profissional selecionada não realiza esse serviço ou não está disponível para essa combinação.${suggestion} Se quiser, posso buscar horários com outra profissional.`,
      };
    }

    return {
      reply:
        "Não encontrei opções válidas para os critérios informados. Quer tentar outro serviço, dia ou profissional?",
    };
  }

  if (availabilityResult.offers.length === 0) {
    const allCatalog = await resolveToolResult(tools.listServices.execute({}, toolExecOptions()));
    const budgetText =
      effectivePreferences.maxBudgetCents !== undefined
        ? ` até ${formatPriceCents(effectivePreferences.maxBudgetCents)}`
        : "";

    const affordableServices =
      effectivePreferences.maxBudgetCents !== undefined
        ? allCatalog.services.filter((s) => s.priceCents <= effectivePreferences.maxBudgetCents!)
        : allCatalog.services;

    if (effectivePreferences.maxBudgetCents !== undefined && affordableServices.length === 0) {
      const cheapest = [...allCatalog.services].sort((a, b) => a.priceCents - b.priceCents)[0];
      const cheapestHint = cheapest
        ? ` Nosso serviço mais acessível no momento é ${cheapest.name} por ${cheapest.priceFormatted}.`
        : "";

      return {
        reply: `Não encontrei nenhum serviço nem horário disponível dentro do orçamento de ${formatPriceCents(effectivePreferences.maxBudgetCents)}.${cheapestHint} Se puder ajustar o orçamento, busco as vagas na hora.`,
      };
    }

    if (
      effectivePreferences.serviceId &&
      effectivePreferences.maxBudgetCents !== undefined &&
      affordableServices.length > 0
    ) {
      const alternatives = affordableServices
        .map((s) => `${s.name} (${s.priceFormatted})`)
        .join(", ");
      return {
        reply: `Não encontrei horários para o serviço escolhido${budgetText}. Dentro desse orçamento temos: ${alternatives}. Gostaria que eu busque vagas para uma dessas opções?`,
      };
    }

    return {
      reply: `Não encontrei horários disponíveis${budgetText} para os filtros escolhidos. Posso verificar outro dia da semana, outro período (manhã/tarde) ou outra profissional?`,
    };
  }

  const headerParts: string[] = [];
  if (invalidatedOffersCount > 0) {
    headerParts.push("Atualizei suas preferências e substituí as opções anteriores.");
  }
  headerParts.push(
    `Encontrei ${availabilityResult.offers.length} opção(ões) disponível(is) no ${organization.name}:`,
  );

  const offerLines = availabilityResult.offers.map((offer) =>
    formatOfferLine(offer, organization.timezone),
  );

  return {
    reply: `${headerParts.join(" ")}\n${offerLines.join("\n")}\n\nPara confirmar sua reserva, clique no botão "Confirmar horário" na opção desejada.`,
  };
}
