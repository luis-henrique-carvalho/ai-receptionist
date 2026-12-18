import "server-only";

import { eq } from "drizzle-orm";
import { db, estabelecimentos, type DbExecutor } from "@/infrastructure/db";
import type { OrganizationDTO } from "./schemas";

function mapOrganization(row: typeof estabelecimentos.$inferSelect): OrganizationDTO {
  return {
    id: row.id,
    slug: row.slug,
    name: row.nome,
    timezone: row.fusoHorario,
  };
}

/**
 * Finds an organization by its public slug.
 */
export async function findOrganizationBySlug(
  slug: string,
  executor: DbExecutor = db,
): Promise<OrganizationDTO | null> {
  const [row] = await executor
    .select()
    .from(estabelecimentos)
    .where(eq(estabelecimentos.slug, slug))
    .limit(1);

  return row ? mapOrganization(row) : null;
}

/**
 * Finds an organization by its UUID identifier.
 */
export async function findOrganizationById(
  id: string,
  executor: DbExecutor = db,
): Promise<OrganizationDTO | null> {
  const [row] = await executor
    .select()
    .from(estabelecimentos)
    .where(eq(estabelecimentos.id, id))
    .limit(1);

  return row ? mapOrganization(row) : null;
}
