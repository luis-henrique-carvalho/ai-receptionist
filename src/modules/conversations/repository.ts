import "server-only";

import { and, asc, eq } from "drizzle-orm";
import {
  conversas,
  db,
  estabelecimentos,
  mensagens,
  ofertasHorario,
  type DbExecutor,
  type DbTransaction,
  type PreferenciasConversa,
  type RastroTurno,
} from "@/infrastructure/db";
import {
  detectPreferenceChanges,
  isOfferCompatibleWithPreferences,
  mergePreferences,
} from "./rules";
import type {
  ConversationDTO,
  ConversationPreferences,
  ConversationPreferencesPatch,
  MessageDTO,
  MessageRole,
  TimePeriodPreference,
  UpdateConversationPreferencesResult,
} from "./schemas";

const DB_TO_DOMAIN_PERIOD: Record<
  NonNullable<PreferenciasConversa["periodo"]>,
  TimePeriodPreference
> = {
  manha: "morning",
  tarde: "afternoon",
  noite: "evening",
  qualquer: "any",
};

const DOMAIN_TO_DB_PERIOD: Record<
  TimePeriodPreference,
  NonNullable<PreferenciasConversa["periodo"]>
> = {
  morning: "manha",
  afternoon: "tarde",
  evening: "noite",
  any: "qualquer",
};

function fromDbPreferences(
  dbPref: PreferenciasConversa | null | undefined,
): ConversationPreferences {
  if (!dbPref) {
    return {};
  }
  const result: ConversationPreferences = {};
  if (dbPref.servicoId !== undefined) result.serviceId = dbPref.servicoId;
  if (dbPref.servicoNome !== undefined) result.serviceName = dbPref.servicoNome;
  if (dbPref.profissionalId !== undefined) result.professionalId = dbPref.profissionalId;
  if (dbPref.profissionalNome !== undefined) result.professionalName = dbPref.profissionalNome;
  if (dbPref.orcamentoMaxCentavos !== undefined)
    result.maxBudgetCents = dbPref.orcamentoMaxCentavos;
  if (dbPref.data !== undefined) result.date = dbPref.data;
  if (dbPref.periodo !== undefined) result.period = DB_TO_DOMAIN_PERIOD[dbPref.periodo];
  return result;
}

function toDbPreferences(pref: ConversationPreferences): PreferenciasConversa {
  const result: PreferenciasConversa = {};
  if (pref.serviceId !== undefined) result.servicoId = pref.serviceId;
  if (pref.serviceName !== undefined) result.servicoNome = pref.serviceName;
  if (pref.professionalId !== undefined) result.profissionalId = pref.professionalId;
  if (pref.professionalName !== undefined) result.profissionalNome = pref.professionalName;
  if (pref.maxBudgetCents !== undefined) result.orcamentoMaxCentavos = pref.maxBudgetCents;
  if (pref.date !== undefined) result.data = pref.date;
  if (pref.period !== undefined) result.periodo = DOMAIN_TO_DB_PERIOD[pref.period];
  return result;
}

function fromDbRole(role: "cliente" | "atendente"): MessageRole {
  return role === "cliente" ? "customer" : "assistant";
}

function toDbRole(role: MessageRole): "cliente" | "atendente" {
  return role === "customer" ? "cliente" : "atendente";
}

function mapConversation(row: typeof conversas.$inferSelect): ConversationDTO {
  return {
    id: row.id,
    organizationId: row.estabelecimentoId,
    customerId: row.clienteId ?? null,
    channel: row.canal,
    attendanceStatus: row.statusAtendimento,
    handoffReason: row.transbordoMotivo ?? null,
    preferences: fromDbPreferences(row.preferencias),
    version: row.versao,
    createdAt: row.criadaEm,
    updatedAt: row.atualizadaEm,
  };
}

export async function markConversationWaitingForHuman(
  organizationId: string,
  conversationId: string,
  reason: string,
  pauseHours: number,
  executor: DbExecutor = db,
): Promise<ConversationDTO | null> {
  const pausedUntil = new Date(Date.now() + pauseHours * 3600_000);
  const [row] = await executor
    .update(conversas)
    .set({
      statusAtendimento: "aguardando_humano",
      transbordoMotivo: reason,
      transbordoEm: new Date(),
      iaPausadaAte: pausedUntil,
      atualizadaEm: new Date(),
    })
    .where(and(eq(conversas.estabelecimentoId, organizationId), eq(conversas.id, conversationId)))
    .returning();

  return row ? mapConversation(row) : null;
}

function mapMessage(row: typeof mensagens.$inferSelect): MessageDTO {
  return {
    id: row.id,
    conversationId: row.conversaId,
    organizationId: row.estabelecimentoId,
    role: fromDbRole(row.papel),
    content: row.conteudo,
    offerIds: row.ofertasIds ?? null,
    trace: row.rastro ?? null,
    createdAt: row.criadaEm,
  };
}

/**
 * Inserts a new conversation scoped to the given organization.
 */
export async function insertConversation(
  organizationId: string,
  preferences: ConversationPreferences,
  executor: DbExecutor = db,
): Promise<ConversationDTO> {
  const [row] = await executor
    .insert(conversas)
    .values({
      estabelecimentoId: organizationId,
      preferencias: toDbPreferences(preferences),
      versao: 1,
    })
    .returning();

  if (!row) {
    throw new Error("Failed to insert conversation.");
  }

  return mapConversation(row);
}

/**
 * Queries a conversation by (organizationId, conversationId).
 */
export async function findConversationById(
  organizationId: string,
  conversationId: string,
  executor: DbExecutor = db,
): Promise<ConversationDTO | null> {
  const [row] = await executor
    .select()
    .from(conversas)
    .where(and(eq(conversas.estabelecimentoId, organizationId), eq(conversas.id, conversationId)))
    .limit(1);

  return row ? mapConversation(row) : null;
}

/**
 * Locks the conversation row with SELECT ... FOR UPDATE inside a transaction.
 */
export async function findConversationForUpdate(
  organizationId: string,
  conversationId: string,
  tx: DbTransaction,
): Promise<ConversationDTO | null> {
  const [row] = await tx
    .select()
    .from(conversas)
    .where(and(eq(conversas.estabelecimentoId, organizationId), eq(conversas.id, conversationId)))
    .for("update")
    .limit(1);

  return row ? mapConversation(row) : null;
}

/**
 * Queries all messages for a conversation in chronological order, scoped by organization.
 */
export async function findMessagesByConversation(
  organizationId: string,
  conversationId: string,
  executor: DbExecutor = db,
): Promise<MessageDTO[]> {
  const rows = await executor
    .select()
    .from(mensagens)
    .where(
      and(
        eq(mensagens.estabelecimentoId, organizationId),
        eq(mensagens.conversaId, conversationId),
      ),
    )
    .orderBy(asc(mensagens.criadaEm));

  return rows.map(mapMessage);
}

/**
 * Records a message in a conversation after verifying tenant ownership.
 */
export async function insertMessageInConversation(params: {
  organizationId: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  offerIds: string[] | null;
  trace: RastroTurno | null;
}): Promise<MessageDTO | null> {
  return db.transaction(async (tx) => {
    const conversation = await findConversationById(
      params.organizationId,
      params.conversationId,
      tx,
    );
    if (!conversation) {
      return null;
    }

    const [row] = await tx
      .insert(mensagens)
      .values({
        estabelecimentoId: params.organizationId,
        conversaId: params.conversationId,
        papel: toDbRole(params.role),
        conteudo: params.content,
        ofertasIds: params.offerIds,
        rastro: params.trace,
      })
      .returning();

    if (!row) {
      throw new Error("Failed to insert message.");
    }

    await tx
      .update(conversas)
      .set({ atualizadaEm: new Date() })
      .where(
        and(
          eq(conversas.estabelecimentoId, params.organizationId),
          eq(conversas.id, params.conversationId),
        ),
      );

    return mapMessage(row);
  });
}

/**
 * Updates conversation preferences under SELECT ... FOR UPDATE, increments version,
 * and invalidates incompatible active time slot offers in the same transaction.
 */
export async function updatePreferencesWithLock(params: {
  organizationId: string;
  conversationId: string;
  preferences: ConversationPreferencesPatch;
  mode: "merge" | "replace";
}): Promise<UpdateConversationPreferencesResult | null> {
  return db.transaction(async (tx) => {
    const conversation = await findConversationForUpdate(
      params.organizationId,
      params.conversationId,
      tx,
    );
    if (!conversation) {
      return null;
    }

    const [organization] = await tx
      .select({ timezone: estabelecimentos.fusoHorario })
      .from(estabelecimentos)
      .where(eq(estabelecimentos.id, params.organizationId))
      .limit(1);

    const timezone = organization?.timezone ?? "America/Sao_Paulo";
    const nextPreferences = mergePreferences(
      conversation.preferences,
      params.preferences,
      params.mode,
    );
    const changes = detectPreferenceChanges(conversation.preferences, nextPreferences);

    const metadataChanged =
      conversation.preferences.serviceName !== nextPreferences.serviceName ||
      conversation.preferences.professionalName !== nextPreferences.professionalName;

    if (!changes.changed && !metadataChanged) {
      return {
        conversation,
        invalidatedOfferIds: [],
        versionIncremented: false,
      };
    }

    const nextVersion = changes.changed ? conversation.version + 1 : conversation.version;
    const [updated] = await tx
      .update(conversas)
      .set({
        preferencias: toDbPreferences(nextPreferences),
        versao: nextVersion,
        atualizadaEm: new Date(),
      })
      .where(
        and(
          eq(conversas.estabelecimentoId, params.organizationId),
          eq(conversas.id, params.conversationId),
        ),
      )
      .returning();

    if (!updated) {
      throw new Error("Failed to update conversation preferences.");
    }

    const invalidatedOfferIds: string[] = [];

    if (changes.changed) {
      const activeOffers = await tx
        .select()
        .from(ofertasHorario)
        .where(
          and(
            eq(ofertasHorario.estabelecimentoId, params.organizationId),
            eq(ofertasHorario.conversaId, params.conversationId),
            eq(ofertasHorario.status, "ativa"),
          ),
        );

      for (const offer of activeOffers) {
        const compatibility = isOfferCompatibleWithPreferences(
          {
            serviceId: offer.servicoId,
            professionalId: offer.profissionalId,
            presentedPriceCents: offer.precoCentavosApresentado,
            startsAt: offer.inicio,
          },
          nextPreferences,
          timezone,
        );

        if (!compatibility.compatible) {
          await tx
            .update(ofertasHorario)
            .set({
              status: "invalidada",
              motivoInvalidacao: compatibility.invalidationReason ?? "preferences_changed",
            })
            .where(
              and(
                eq(ofertasHorario.estabelecimentoId, params.organizationId),
                eq(ofertasHorario.conversaId, params.conversationId),
                eq(ofertasHorario.id, offer.id),
              ),
            );
          invalidatedOfferIds.push(offer.id);
        }
      }
    }

    return {
      conversation: mapConversation(updated),
      invalidatedOfferIds,
      versionIncremented: changes.changed,
    };
  });
}
