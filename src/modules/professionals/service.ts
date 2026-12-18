import "server-only";

import {
  findProfessionalsByOrganization,
  findWeeklyAvailabilityByProfessionals,
} from "./repository";
import {
  ListProfessionalsInputSchema,
  ListWeeklyAvailabilityInputSchema,
  type ListProfessionalsInput,
  type ProfessionalDTO,
  type WeeklyAvailabilityDTO,
} from "./schemas";

/**
 * Lists professionals for an organization, optionally filtered by service and active flag.
 */
export async function listProfessionals(input: ListProfessionalsInput): Promise<ProfessionalDTO[]> {
  const parsed = ListProfessionalsInputSchema.parse(input);
  return findProfessionalsByOrganization(parsed.organizationId, {
    serviceId: parsed.serviceId,
    activeOnly: parsed.activeOnly,
  });
}

/**
 * Lists weekly availability schedules for a set of professionals in the organization.
 */
export async function listWeeklyAvailability(
  organizationId: string,
  professionalIds: string[],
): Promise<WeeklyAvailabilityDTO[]> {
  const parsed = ListWeeklyAvailabilityInputSchema.parse({
    organizationId,
    professionalIds,
  });
  return findWeeklyAvailabilityByProfessionals(parsed.organizationId, parsed.professionalIds);
}
