import "server-only";

import { and, asc, eq, gt, inArray, lt, type SQL } from "drizzle-orm";
import {
  conversas,
  db,
  ofertasHorario,
  profissionais,
  profissionaisServicos,
  reservas,
  servicos,
  type DbExecutor,
} from "@/infrastructure/db";
import { SchedulingDomainError } from "./errors";
import { validateOfferForConfirmation, type AvailableSlot } from "./rules";
import type {
  AppointmentDTO,
  AppointmentStatus,
  ConfirmOfferResult,
  TimeSlotOfferDTO,
  TimeSlotOfferStatus,
} from "./schemas";

type PostgresErrorShape = {
  code?: string;
  constraint_name?: string;
  constraint?: string;
  cause?: unknown;
};

const DB_TO_DOMAIN_OFFER_STATUS: Record<
  typeof ofertasHorario.$inferSelect.status,
  TimeSlotOfferStatus
> = {
  ativa: "active",
  invalidada: "invalidated",
  confirmada: "confirmed",
  expirada: "expired",
};

const DOMAIN_TO_DB_OFFER_STATUS: Record<
  TimeSlotOfferStatus,
  typeof ofertasHorario.$inferSelect.status
> = {
  active: "ativa",
  invalidated: "invalidada",
  confirmed: "confirmada",
  expired: "expirada",
};

const DB_TO_DOMAIN_APPOINTMENT_STATUS: Record<
  typeof reservas.$inferSelect.status,
  AppointmentStatus
> = {
  confirmada: "confirmed",
  cancelada: "cancelled",
};

const DOMAIN_TO_DB_APPOINTMENT_STATUS: Record<
  AppointmentStatus,
  typeof reservas.$inferSelect.status
> = {
  confirmed: "confirmada",
  cancelled: "cancelada",
};

function extractPostgresError(error: unknown): { code?: string; constraint?: string } {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth++) {
    const obj = current as PostgresErrorShape;
    if (typeof obj.code === "string") {
      return {
        code: obj.code,
        constraint: obj.constraint_name ?? obj.constraint,
      };
    }
    current = obj.cause;
  }
  return {};
}

function mapAppointment(
  row: typeof reservas.$inferSelect,
  serviceName: string,
  professionalName: string,
): AppointmentDTO {
  return {
    id: row.id,
    organizationId: row.estabelecimentoId,
    offerId: row.ofertaId,
    conversationId: row.conversaId,
    serviceId: row.servicoId,
    serviceName,
    professionalId: row.profissionalId,
    professionalName,
    customerName: row.clienteNome,
    startsAt: row.inicio,
    endsAt: row.fim,
    confirmedPriceCents: row.precoCentavosConfirmado,
    confirmedDurationMinutes: row.duracaoMinutosConfirmada,
    status: DB_TO_DOMAIN_APPOINTMENT_STATUS[row.status],
    createdAt: row.criadaEm,
  };
}

function mapOffer(
  row: typeof ofertasHorario.$inferSelect,
  serviceName: string,
  professionalName: string,
): TimeSlotOfferDTO {
  return {
    id: row.id,
    conversationId: row.conversaId,
    organizationId: row.estabelecimentoId,
    serviceId: row.servicoId,
    serviceName,
    professionalId: row.profissionalId,
    professionalName,
    startsAt: row.inicio,
    endsAt: row.fim,
    presentedPriceCents: row.precoCentavosApresentado,
    presentedDurationMinutes: row.duracaoMinutosApresentada,
    conversationVersion: row.versaoConversa,
    status: DB_TO_DOMAIN_OFFER_STATUS[row.status],
    invalidationReason: row.motivoInvalidacao ?? null,
    createdAt: row.criadaEm,
  };
}

/**
 * Queries confirmed appointments overlapping [rangeStart, rangeEnd) for the specified professionals.
 */
export async function findConfirmedAppointmentsInRange(
  organizationId: string,
  professionalIds: readonly string[],
  rangeStart: Date,
  rangeEnd: Date,
  executor: DbExecutor = db,
): Promise<Array<{ professionalId: string; startsAt: Date; endsAt: Date }>> {
  if (professionalIds.length === 0) {
    return [];
  }

  const rows = await executor
    .select({
      professionalId: reservas.profissionalId,
      startsAt: reservas.inicio,
      endsAt: reservas.fim,
    })
    .from(reservas)
    .where(
      and(
        eq(reservas.estabelecimentoId, organizationId),
        eq(reservas.status, "confirmada"),
        inArray(reservas.profissionalId, [...professionalIds]),
        lt(reservas.inicio, rangeEnd),
        gt(reservas.fim, rangeStart),
      ),
    );

  return rows;
}

/**
 * Persists generated time slot offers tied to the current conversation version.
 */
export async function insertTimeSlotOffers(
  organizationId: string,
  conversationId: string,
  conversationVersion: number,
  slots: readonly AvailableSlot[],
  executor: DbExecutor = db,
): Promise<TimeSlotOfferDTO[]> {
  if (slots.length === 0) {
    return [];
  }

  const inserted = await executor
    .insert(ofertasHorario)
    .values(
      slots.map((slot) => ({
        estabelecimentoId: organizationId,
        conversaId: conversationId,
        servicoId: slot.serviceId,
        profissionalId: slot.professionalId,
        inicio: slot.startsAt,
        fim: slot.endsAt,
        precoCentavosApresentado: slot.priceCents,
        duracaoMinutosApresentada: slot.durationMinutes,
        versaoConversa: conversationVersion,
        status: "ativa" as const,
      })),
    )
    .returning();

  return inserted.map((row, idx) => {
    const slot = slots[idx];
    return mapOffer(row, slot?.serviceName ?? "", slot?.professionalName ?? "");
  });
}

/**
 * Queries time slot offers belonging to a conversation and organization.
 */
export async function findOffersByConversation(
  organizationId: string,
  conversationId: string,
  options: { activeOnly?: boolean } = {},
  executor: DbExecutor = db,
): Promise<TimeSlotOfferDTO[]> {
  const conditions: SQL[] = [
    eq(ofertasHorario.estabelecimentoId, organizationId),
    eq(ofertasHorario.conversaId, conversationId),
  ];

  if (options.activeOnly) {
    conditions.push(eq(ofertasHorario.status, "ativa"));
  }

  const rows = await executor
    .select({
      offer: ofertasHorario,
      serviceName: servicos.nome,
      professionalName: profissionais.nome,
    })
    .from(ofertasHorario)
    .innerJoin(
      servicos,
      and(
        eq(servicos.estabelecimentoId, ofertasHorario.estabelecimentoId),
        eq(servicos.id, ofertasHorario.servicoId),
      ),
    )
    .innerJoin(
      profissionais,
      and(
        eq(profissionais.estabelecimentoId, ofertasHorario.estabelecimentoId),
        eq(profissionais.id, ofertasHorario.profissionalId),
      ),
    )
    .where(and(...conditions))
    .orderBy(asc(ofertasHorario.inicio), asc(ofertasHorario.criadaEm));

  return rows.map((row) => mapOffer(row.offer, row.serviceName, row.professionalName));
}

async function findAppointmentByOfferId(
  organizationId: string,
  offerId: string,
  executor: DbExecutor = db,
): Promise<AppointmentDTO | null> {
  const [row] = await executor
    .select({
      appointment: reservas,
      serviceName: servicos.nome,
      professionalName: profissionais.nome,
    })
    .from(reservas)
    .innerJoin(
      servicos,
      and(
        eq(servicos.estabelecimentoId, reservas.estabelecimentoId),
        eq(servicos.id, reservas.servicoId),
      ),
    )
    .innerJoin(
      profissionais,
      and(
        eq(profissionais.estabelecimentoId, reservas.estabelecimentoId),
        eq(profissionais.id, reservas.profissionalId),
      ),
    )
    .where(and(eq(reservas.estabelecimentoId, organizationId), eq(reservas.ofertaId, offerId)))
    .limit(1);

  return row ? mapAppointment(row.appointment, row.serviceName, row.professionalName) : null;
}

/**
 * Executes the full transactional confirmation protocol for a time slot offer.
 */
export async function executeTransactionalOfferConfirmation(params: {
  organizationId: string;
  conversationId: string;
  offerId: string;
  customerName: string;
  now: Date;
}): Promise<ConfirmOfferResult> {
  type TxOutcome =
    { ok: true; result: ConfirmOfferResult } | { ok: false; error: SchedulingDomainError };

  let targetProfessionalId: string | undefined;

  try {
    const outcome = await db.transaction<TxOutcome>(async (tx) => {
      const [conversation] = await tx
        .select()
        .from(conversas)
        .where(
          and(
            eq(conversas.estabelecimentoId, params.organizationId),
            eq(conversas.id, params.conversationId),
          ),
        )
        .for("update")
        .limit(1);

      if (!conversation) {
        return {
          ok: false,
          error: new SchedulingDomainError(
            "CONVERSATION_NOT_FOUND",
            "Conversation not found for this organization.",
          ),
        };
      }

      const [offer] = await tx
        .select()
        .from(ofertasHorario)
        .where(
          and(
            eq(ofertasHorario.estabelecimentoId, params.organizationId),
            eq(ofertasHorario.conversaId, params.conversationId),
            eq(ofertasHorario.id, params.offerId),
          ),
        )
        .for("update")
        .limit(1);

      if (!offer) {
        return {
          ok: false,
          error: new SchedulingDomainError(
            "OFFER_NOT_FOUND",
            "Time slot offer not found for this conversation and organization.",
          ),
        };
      }

      targetProfessionalId = offer.profissionalId;

      const existingAppointment = await findAppointmentByOfferId(
        params.organizationId,
        offer.id,
        tx,
      );
      if (existingAppointment) {
        return {
          ok: true,
          result: {
            outcome: "reused",
            appointment: existingAppointment,
          },
        };
      }

      const [service] = await tx
        .select()
        .from(servicos)
        .where(
          and(
            eq(servicos.estabelecimentoId, params.organizationId),
            eq(servicos.id, offer.servicoId),
          ),
        )
        .limit(1);

      const [professional] = await tx
        .select()
        .from(profissionais)
        .where(
          and(
            eq(profissionais.estabelecimentoId, params.organizationId),
            eq(profissionais.id, offer.profissionalId),
          ),
        )
        .limit(1);

      const [qualification] = await tx
        .select()
        .from(profissionaisServicos)
        .where(
          and(
            eq(profissionaisServicos.estabelecimentoId, params.organizationId),
            eq(profissionaisServicos.profissionalId, offer.profissionalId),
            eq(profissionaisServicos.servicoId, offer.servicoId),
          ),
        )
        .limit(1);

      const validation = validateOfferForConfirmation({
        offer: {
          status: DB_TO_DOMAIN_OFFER_STATUS[offer.status],
          startsAt: offer.inicio,
          conversationVersion: offer.versaoConversa,
          presentedPriceCents: offer.precoCentavosApresentado,
          presentedDurationMinutes: offer.duracaoMinutosApresentada,
          invalidationReason: offer.motivoInvalidacao,
        },
        conversation: {
          version: conversation.versao,
        },
        service: service
          ? {
              active: service.ativo,
              priceCents: service.precoCentavos,
              durationMinutes: service.duracaoMinutos,
            }
          : null,
        professionalEligible: Boolean(professional?.ativa && qualification),
        now: params.now,
      });

      if (!validation.valid) {
        if (validation.nextOfferStatus) {
          await tx
            .update(ofertasHorario)
            .set({
              status: DOMAIN_TO_DB_OFFER_STATUS[validation.nextOfferStatus],
              motivoInvalidacao: validation.invalidationReason ?? null,
            })
            .where(
              and(
                eq(ofertasHorario.estabelecimentoId, params.organizationId),
                eq(ofertasHorario.conversaId, params.conversationId),
                eq(ofertasHorario.id, offer.id),
              ),
            );
        }

        return {
          ok: false,
          error: new SchedulingDomainError(validation.code, validation.message, validation.details),
        };
      }

      if (!service || !professional) {
        throw new Error("Invariant violated after offer validation.");
      }

      const [createdRow] = await tx
        .insert(reservas)
        .values({
          estabelecimentoId: params.organizationId,
          ofertaId: offer.id,
          conversaId: params.conversationId,
          servicoId: offer.servicoId,
          profissionalId: offer.profissionalId,
          clienteNome: params.customerName,
          inicio: offer.inicio,
          fim: offer.fim,
          precoCentavosConfirmado: service.precoCentavos,
          duracaoMinutosConfirmada: service.duracaoMinutos,
          status: "confirmada",
        })
        .returning();

      if (!createdRow) {
        throw new Error("Failed to insert confirmed appointment.");
      }

      await tx
        .update(ofertasHorario)
        .set({
          status: "confirmada",
          motivoInvalidacao: null,
        })
        .where(
          and(
            eq(ofertasHorario.estabelecimentoId, params.organizationId),
            eq(ofertasHorario.conversaId, params.conversationId),
            eq(ofertasHorario.id, offer.id),
          ),
        );

      return {
        ok: true,
        result: {
          outcome: "created",
          appointment: mapAppointment(createdRow, service.nome, professional.nome),
        },
      };
    });

    if (!outcome.ok) {
      throw outcome.error;
    }

    return outcome.result;
  } catch (err) {
    if (err instanceof SchedulingDomainError) {
      throw err;
    }

    const pgError = extractPostgresError(err);
    if (pgError.code === "23P01") {
      throw new SchedulingDomainError(
        "SLOT_OCCUPIED",
        "This time slot was just booked by another appointment. Please choose another available option.",
        {
          offerId: params.offerId,
          professionalId: targetProfessionalId,
        },
      );
    }

    if (pgError.code === "23505" && pgError.constraint === "reservas_oferta_unique") {
      const existingAppointment = await findAppointmentByOfferId(
        params.organizationId,
        params.offerId,
      );
      if (existingAppointment) {
        return {
          outcome: "reused",
          appointment: existingAppointment,
        };
      }
    }

    throw err;
  }
}

/**
 * Queries appointments for an organization with joined service and professional names.
 */
export async function findAppointmentsByOrganization(
  params: {
    organizationId: string;
    startDate?: Date;
    endDate?: Date;
    professionalId?: string;
    status: AppointmentStatus;
  },
  executor: DbExecutor = db,
): Promise<AppointmentDTO[]> {
  const conditions: SQL[] = [
    eq(reservas.estabelecimentoId, params.organizationId),
    eq(reservas.status, DOMAIN_TO_DB_APPOINTMENT_STATUS[params.status]),
  ];

  if (params.professionalId) {
    conditions.push(eq(reservas.profissionalId, params.professionalId));
  }
  if (params.startDate) {
    conditions.push(gt(reservas.fim, params.startDate));
  }
  if (params.endDate) {
    conditions.push(lt(reservas.inicio, params.endDate));
  }

  const rows = await executor
    .select({
      appointment: reservas,
      serviceName: servicos.nome,
      professionalName: profissionais.nome,
    })
    .from(reservas)
    .innerJoin(
      servicos,
      and(
        eq(servicos.estabelecimentoId, reservas.estabelecimentoId),
        eq(servicos.id, reservas.servicoId),
      ),
    )
    .innerJoin(
      profissionais,
      and(
        eq(profissionais.estabelecimentoId, reservas.estabelecimentoId),
        eq(profissionais.id, reservas.profissionalId),
      ),
    )
    .where(and(...conditions))
    .orderBy(asc(reservas.inicio), asc(reservas.criadaEm));

  return rows.map((row) => mapAppointment(row.appointment, row.serviceName, row.professionalName));
}
