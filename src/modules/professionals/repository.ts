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
