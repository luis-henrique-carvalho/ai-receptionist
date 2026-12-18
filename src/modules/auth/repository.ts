import "server-only";

import { asc, eq } from "drizzle-orm";
import {
  db,
  estabelecimentos,
  vinculosEstabelecimento,
  type DbExecutor,
} from "@/infrastructure/db";
import type { StaffMembershipDTO } from "./schemas";

/**
 * Lists all active organization memberships linked to the authenticated user.
 */
export async function findStaffMembershipsByUserId(
  userId: string,
  executor: DbExecutor = db,
): Promise<StaffMembershipDTO[]> {
  const rows = await executor
    .select({
      organizationId: estabelecimentos.id,
      organizationSlug: estabelecimentos.slug,
      organizationName: estabelecimentos.nome,
      timezone: estabelecimentos.fusoHorario,
      role: vinculosEstabelecimento.papel,
    })
    .from(vinculosEstabelecimento)
    .innerJoin(estabelecimentos, eq(estabelecimentos.id, vinculosEstabelecimento.estabelecimentoId))
    .where(eq(vinculosEstabelecimento.userId, userId))
    .orderBy(asc(estabelecimentos.nome));

  return rows;
}
