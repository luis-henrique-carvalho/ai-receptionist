import "server-only";

import { asc, eq } from "drizzle-orm";
import { db, estabelecimentos, member, organization, type DbExecutor } from "@/infrastructure/db";
import type { StaffMembershipDTO } from "./schemas";

/**
 * Lists all active organization memberships linked to the authenticated user via Better Auth
 * `member` and `organization` tables.
 */
export async function findStaffMembershipsByUserId(
  userId: string,
  executor: DbExecutor = db,
): Promise<StaffMembershipDTO[]> {
  return executor
    .select({
      organizationId: estabelecimentos.id,
      authOrganizationId: estabelecimentos.authOrganizationId,
      organizationSlug: estabelecimentos.slug,
      organizationName: estabelecimentos.nome,
      timezone: estabelecimentos.fusoHorario,
      role: member.role,
    })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .innerJoin(estabelecimentos, eq(estabelecimentos.authOrganizationId, organization.id))
    .where(eq(member.userId, userId))
    .orderBy(asc(estabelecimentos.nome));
}
