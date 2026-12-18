import "server-only";

import { and, asc, eq, inArray, type SQL } from "drizzle-orm";
import {
  db,
  disponibilidadesProfissional,
  profissionais,
  profissionaisServicos,
  type DbExecutor,
} from "@/infrastructure/db";
import type { ProfessionalDTO, WeeklyAvailabilityDTO } from "./schemas";

function mapProfessional(row: typeof profissionais.$inferSelect): ProfessionalDTO {
  return {
    id: row.id,
    organizationId: row.estabelecimentoId,
    name: row.nome,
    active: row.ativa,
  };
}

function mapWeeklyAvailability(
  row: typeof disponibilidadesProfissional.$inferSelect,
): WeeklyAvailabilityDTO {
  return {
    id: row.id,
    organizationId: row.estabelecimentoId,
    professionalId: row.profissionalId,
    dayOfWeek: row.diaSemana,
    startTime: row.horaInicio,
    endTime: row.horaFim,
  };
}

/**
 * Queries professionals for an organization, optionally filtered by service eligibility.
 */
export async function findProfessionalsByOrganization(
  organizationId: string,
  options: { serviceId?: string; activeOnly?: boolean } = {},
  executor: DbExecutor = db,
): Promise<ProfessionalDTO[]> {
  const activeOnly = options.activeOnly ?? true;
  const conditions: SQL[] = [eq(profissionais.estabelecimentoId, organizationId)];

  if (activeOnly) {
    conditions.push(eq(profissionais.ativa, true));
  }

  if (options.serviceId) {
    const rows = await executor
      .select({ professional: profissionais })
      .from(profissionais)
      .innerJoin(
        profissionaisServicos,
        and(
          eq(profissionaisServicos.estabelecimentoId, profissionais.estabelecimentoId),
          eq(profissionaisServicos.profissionalId, profissionais.id),
          eq(profissionaisServicos.servicoId, options.serviceId),
        ),
      )
      .where(and(...conditions))
      .orderBy(asc(profissionais.nome));

    return rows.map((item) => mapProfessional(item.professional));
  }

  const rows = await executor
    .select()
    .from(profissionais)
    .where(and(...conditions))
    .orderBy(asc(profissionais.nome));

  return rows.map(mapProfessional);
}

/**
 * Queries weekly availability windows for the given professionals within the organization.
 */
export async function findWeeklyAvailabilityByProfessionals(
  organizationId: string,
  professionalIds: readonly string[],
  executor: DbExecutor = db,
): Promise<WeeklyAvailabilityDTO[]> {
  if (professionalIds.length === 0) {
    return [];
  }

  const rows = await executor
    .select()
    .from(disponibilidadesProfissional)
    .where(
      and(
        eq(disponibilidadesProfissional.estabelecimentoId, organizationId),
        inArray(disponibilidadesProfissional.profissionalId, [...professionalIds]),
      ),
    )
    .orderBy(
      asc(disponibilidadesProfissional.profissionalId),
      asc(disponibilidadesProfissional.diaSemana),
      asc(disponibilidadesProfissional.horaInicio),
    );

  return rows.map(mapWeeklyAvailability);
}

export async function findProfessionalById(
  organizationId: string,
  professionalId: string,
  executor: DbExecutor = db,
): Promise<ProfessionalDTO | null> {
  const [row] = await executor
    .select()
    .from(profissionais)
    .where(
      and(
        eq(profissionais.estabelecimentoId, organizationId),
        eq(profissionais.id, professionalId),
      ),
    )
    .limit(1);

  return row ? mapProfessional(row) : null;
}

export async function findProfessionalServiceLinks(
  organizationId: string,
  professionalIds: readonly string[],
  executor: DbExecutor = db,
): Promise<Array<{ professionalId: string; serviceId: string }>> {
  if (professionalIds.length === 0) {
    return [];
  }

  const rows = await executor
    .select({
      professionalId: profissionaisServicos.profissionalId,
      serviceId: profissionaisServicos.servicoId,
    })
    .from(profissionaisServicos)
    .where(
      and(
        eq(profissionaisServicos.estabelecimentoId, organizationId),
        inArray(profissionaisServicos.profissionalId, [...professionalIds]),
      ),
    );

  return rows;
}

export async function insertProfessionalRecord(
  organizationId: string,
  name: string,
  active: boolean,
  executor: DbExecutor = db,
): Promise<ProfessionalDTO> {
  const [row] = await executor
    .insert(profissionais)
    .values({
      estabelecimentoId: organizationId,
      nome: name,
      ativa: active,
    })
    .returning();

  if (!row) {
    throw new Error("Failed to insert professional.");
  }

  return mapProfessional(row);
}

export async function updateProfessionalRecord(
  organizationId: string,
  professionalId: string,
  patch: Partial<{ nome: string; ativa: boolean }>,
  executor: DbExecutor = db,
): Promise<ProfessionalDTO | null> {
  const [row] = await executor
    .update(profissionais)
    .set(patch)
    .where(
      and(
        eq(profissionais.estabelecimentoId, organizationId),
        eq(profissionais.id, professionalId),
      ),
    )
    .returning();

  return row ? mapProfessional(row) : null;
}

export async function replaceProfessionalServicesRecords(
  organizationId: string,
  professionalId: string,
  serviceIds: string[],
  executor: DbExecutor = db,
): Promise<string[]> {
  await executor
    .delete(profissionaisServicos)
    .where(
      and(
        eq(profissionaisServicos.estabelecimentoId, organizationId),
        eq(profissionaisServicos.profissionalId, professionalId),
      ),
    );

  const uniqueServiceIds = Array.from(new Set(serviceIds));
  if (uniqueServiceIds.length > 0) {
    await executor.insert(profissionaisServicos).values(
      uniqueServiceIds.map((servicoId) => ({
        estabelecimentoId: organizationId,
        profissionalId: professionalId,
        servicoId,
      })),
    );
  }

  return uniqueServiceIds;
}

export async function replaceWeeklyAvailabilityRecords(
  organizationId: string,
  professionalId: string,
  slots: Array<{ dayOfWeek: number; startTime: string; endTime: string }>,
  executor: DbExecutor = db,
): Promise<WeeklyAvailabilityDTO[]> {
  await executor
    .delete(disponibilidadesProfissional)
    .where(
      and(
        eq(disponibilidadesProfissional.estabelecimentoId, organizationId),
        eq(disponibilidadesProfissional.profissionalId, professionalId),
      ),
    );

  if (slots.length === 0) {
    return [];
  }

  const inserted = await executor
    .insert(disponibilidadesProfissional)
    .values(
      slots.map((slot) => ({
        estabelecimentoId: organizationId,
        profissionalId: professionalId,
        diaSemana: slot.dayOfWeek,
        horaInicio: slot.startTime,
        horaFim: slot.endTime,
      })),
    )
    .returning();

  return inserted.map(mapWeeklyAvailability);
}
