import "server-only";

import {
  findAIConfigurationByOrganizationId,
  findOrganizationById,
  findOrganizationBySlug,
  upsertAIConfigurationRecord,
} from "./repository";
import {
  GetOrganizationByIdInputSchema,
  GetOrganizationBySlugInputSchema,
  UpsertAIConfigurationInputSchema,
  type AIConfigurationDTO,
  type OrganizationDTO,
  type UpsertAIConfigurationInput,
} from "./schemas";

/**
 * Typed domain error thrown when an organization cannot be found.
 */
export class OrganizationNotFoundError extends Error {
  readonly code = "ORGANIZATION_NOT_FOUND" as const;

  constructor(identifier: string) {
    super(`Organization not found: ${identifier}`);
    this.name = "OrganizationNotFoundError";
  }
}

/**
 * Retrieves an organization by slug or throws OrganizationNotFoundError.
 */
export async function getOrganizationBySlug(slug: string): Promise<OrganizationDTO> {
  const parsed = GetOrganizationBySlugInputSchema.parse({ slug });
  const organization = await findOrganizationBySlug(parsed.slug);

  if (!organization) {
    throw new OrganizationNotFoundError(parsed.slug);
  }

  return organization;
}

/**
 * Retrieves an organization by ID or throws OrganizationNotFoundError.
 */
export async function getOrganizationById(id: string): Promise<OrganizationDTO> {
  const parsed = GetOrganizationByIdInputSchema.parse({ id });
  const organization = await findOrganizationById(parsed.id);

  if (!organization) {
    throw new OrganizationNotFoundError(parsed.id);
  }

  return organization;
}

const DEFAULT_AI_CONFIGURATION = (organizationId: string): AIConfigurationDTO => ({
  organizationId,
  toneOfVoice: "cordial e objetivo",
  extraInstructions: "",
  minCancelNoticeHours: 2,
  minRescheduleNoticeHours: 2,
  humanPauseHours: 12,
  debounceSeconds: 4,
  allowAiCancellation: true,
  allowAiReschedule: true,
  preferredModel: null,
  updatedAt: new Date(0).toISOString(),
});

/**
 * Returns the structured AI configuration and policy parameters for an organization,
 * falling back to safe defaults when no custom row exists yet.
 */
export async function getAIConfiguration(organizationId: string): Promise<AIConfigurationDTO> {
  const existing = await findAIConfigurationByOrganizationId(organizationId);
  return existing ?? DEFAULT_AI_CONFIGURATION(organizationId);
}

/**
 * Updates or inserts structured AI configuration and booking policies for an organization.
 */
export async function upsertAIConfiguration(
  rawInput: UpsertAIConfigurationInput,
): Promise<AIConfigurationDTO> {
  const input = UpsertAIConfigurationInputSchema.parse(rawInput);

  return upsertAIConfigurationRecord(input.organizationId, {
    ...(input.toneOfVoice !== undefined ? { tomVoz: input.toneOfVoice } : {}),
    ...(input.extraInstructions !== undefined ? { instrucoesExtras: input.extraInstructions } : {}),
    ...(input.minCancelNoticeHours !== undefined
      ? { antecedenciaMinimaCancelamentoHoras: input.minCancelNoticeHours }
      : {}),
    ...(input.minRescheduleNoticeHours !== undefined
      ? { antecedenciaMinimaReagendamentoHoras: input.minRescheduleNoticeHours }
      : {}),
    ...(input.humanPauseHours !== undefined ? { pausaHumanaHoras: input.humanPauseHours } : {}),
    ...(input.debounceSeconds !== undefined ? { debounceIaSegundos: input.debounceSeconds } : {}),
    ...(input.allowAiCancellation !== undefined
      ? { permitirCancelamentoIa: input.allowAiCancellation }
      : {}),
    ...(input.allowAiReschedule !== undefined
      ? { permitirReagendamentoIa: input.allowAiReschedule }
      : {}),
    ...(input.preferredModel !== undefined ? { modeloPreferido: input.preferredModel } : {}),
  });
}
