import "server-only";

import { findServiceById, findServicesByOrganization } from "./repository";
import { filterServices } from "./rules";
import {
  GetServiceByIdInputSchema,
  ListServicesInputSchema,
  type ListServicesInput,
  type ServiceDTO,
} from "./schemas";

/**
 * Lists organization services filtered by activity, maximum budget in cents, and normalized search term.
 */
export async function listServices(input: ListServicesInput): Promise<ServiceDTO[]> {
  const parsed = ListServicesInputSchema.parse(input);
  const baseServices = await findServicesByOrganization(parsed.organizationId, {
    activeOnly: parsed.activeOnly,
  });

  return filterServices(baseServices, {
    activeOnly: parsed.activeOnly,
    maxBudgetCents: parsed.maxBudgetCents,
    searchTerm: parsed.searchTerm,
  });
}

/**
 * Retrieves details for a service scoped to the given organization.
 */
export async function getServiceById(
  organizationId: string,
  serviceId: string,
): Promise<ServiceDTO | null> {
  const parsed = GetServiceByIdInputSchema.parse({ organizationId, serviceId });
  return findServiceById(parsed.organizationId, parsed.serviceId);
}
