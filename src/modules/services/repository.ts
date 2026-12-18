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
