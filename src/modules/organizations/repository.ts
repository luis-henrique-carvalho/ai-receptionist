import "server-only";

import { eq } from "drizzle-orm";
import { configuracoesIa, db, estabelecimentos, type DbExecutor } from "@/infrastructure/db";
import type { AIConfigurationDTO, OrganizationDTO } from "./schemas";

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

function mapAIConfiguration(row: typeof configuracoesIa.$inferSelect): AIConfigurationDTO {
  return {
    organizationId: row.estabelecimentoId,
    toneOfVoice: row.tomVoz,
    extraInstructions: row.instrucoesExtras,
    minCancelNoticeHours: row.antecedenciaMinimaCancelamentoHoras,
    minRescheduleNoticeHours: row.antecedenciaMinimaReagendamentoHoras,
    humanPauseHours: row.pausaHumanaHoras,
    debounceSeconds: row.debounceIaSegundos,
    allowAiCancellation: row.permitirCancelamentoIa,
    allowAiReschedule: row.permitirReagendamentoIa,
    preferredModel: row.modeloPreferido,
    updatedAt: row.atualizadoEm.toISOString(),
  };
}

export async function findAIConfigurationByOrganizationId(
  organizationId: string,
  executor: DbExecutor = db,
): Promise<AIConfigurationDTO | null> {
  const [row] = await executor
    .select()
    .from(configuracoesIa)
    .where(eq(configuracoesIa.estabelecimentoId, organizationId))
    .limit(1);

  return row ? mapAIConfiguration(row) : null;
}

export async function upsertAIConfigurationRecord(
  organizationId: string,
  patch: Partial<{
    tomVoz: string;
    instrucoesExtras: string;
    antecedenciaMinimaCancelamentoHoras: number;
    antecedenciaMinimaReagendamentoHoras: number;
    pausaHumanaHoras: number;
    debounceIaSegundos: number;
    permitirCancelamentoIa: boolean;
    permitirReagendamentoIa: boolean;
    modeloPreferido: string | null;
  }>,
  executor: DbExecutor = db,
): Promise<AIConfigurationDTO> {
  const [row] = await executor
    .insert(configuracoesIa)
    .values({
      estabelecimentoId: organizationId,
      ...patch,
      atualizadoEm: new Date(),
    })
    .onConflictDoUpdate({
      target: configuracoesIa.estabelecimentoId,
      set: {
        ...patch,
        atualizadoEm: new Date(),
      },
    })
    .returning();

  if (!row) {
    throw new Error("Failed to upsert AI configuration.");
  }

  return mapAIConfiguration(row);
}
