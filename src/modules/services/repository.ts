import "server-only";

import { and, asc, eq, type SQL } from "drizzle-orm";
import { db, servicos, type DbExecutor } from "@/infrastructure/db";
import type { ServiceDTO } from "./schemas";

function mapService(row: typeof servicos.$inferSelect): ServiceDTO {
  return {
    id: row.id,
    organizationId: row.estabelecimentoId,
    name: row.nome,
    description: row.descricao,
    priceCents: row.precoCentavos,
    durationMinutes: row.duracaoMinutos,
    active: row.ativo,
  };
}

/**
 * Queries services scoped to an organization, ordered by price and name.
 */
export async function findServicesByOrganization(
  organizationId: string,
  options: { activeOnly?: boolean } = {},
  executor: DbExecutor = db,
): Promise<ServiceDTO[]> {
  const activeOnly = options.activeOnly ?? true;
  const conditions: SQL[] = [eq(servicos.estabelecimentoId, organizationId)];

  if (activeOnly) {
    conditions.push(eq(servicos.ativo, true));
  }

  const rows = await executor
    .select()
    .from(servicos)
    .where(and(...conditions))
    .orderBy(asc(servicos.precoCentavos), asc(servicos.nome));

  return rows.map(mapService);
}

/**
 * Queries a single service scoped by organizationId and serviceId.
 */
export async function findServiceById(
  organizationId: string,
  serviceId: string,
  executor: DbExecutor = db,
): Promise<ServiceDTO | null> {
  const [row] = await executor
    .select()
    .from(servicos)
    .where(and(eq(servicos.estabelecimentoId, organizationId), eq(servicos.id, serviceId)))
    .limit(1);

  return row ? mapService(row) : null;
}

export async function insertServiceRecord(
  input: {
    organizationId: string;
    name: string;
    description: string;
    priceCents: number;
    durationMinutes: number;
    active: boolean;
  },
  executor: DbExecutor = db,
): Promise<ServiceDTO> {
  const [row] = await executor
    .insert(servicos)
    .values({
      estabelecimentoId: input.organizationId,
      nome: input.name,
      descricao: input.description,
      precoCentavos: input.priceCents,
      duracaoMinutos: input.durationMinutes,
      ativo: input.active,
    })
    .returning();

  if (!row) {
    throw new Error("Failed to insert service.");
  }

  return mapService(row);
}

export async function updateServiceRecord(
  organizationId: string,
  serviceId: string,
  patch: Partial<{
    nome: string;
    descricao: string;
    precoCentavos: number;
    duracaoMinutos: number;
    ativo: boolean;
  }>,
  executor: DbExecutor = db,
): Promise<ServiceDTO | null> {
  const [row] = await executor
    .update(servicos)
    .set({
      ...patch,
      atualizadoEm: new Date(),
    })
    .where(and(eq(servicos.estabelecimentoId, organizationId), eq(servicos.id, serviceId)))
    .returning();

  return row ? mapService(row) : null;
}
