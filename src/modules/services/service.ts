import "server-only";

import {
  findServiceById,
  findServicesByOrganization,
  insertServiceRecord,
  updateServiceRecord,
} from "./repository";
import { filterServices } from "./rules";
import {
  CreateServiceInputSchema,
  GetServiceByIdInputSchema,
  ListServicesInputSchema,
  UpdateServiceInputSchema,
  type CreateServiceInput,
  type ListServicesInput,
  type ServiceDTO,
  type UpdateServiceInput,
} from "./schemas";

export class ServiceNotFoundError extends Error {
  readonly code = "SERVICE_NOT_FOUND" as const;
  readonly status = 404 as const;

  constructor(message = "Serviço não encontrado neste estabelecimento.") {
    super(message);
    this.name = "ServiceNotFoundError";
  }
}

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

export async function createService(rawInput: CreateServiceInput): Promise<ServiceDTO> {
  const input = CreateServiceInputSchema.parse(rawInput);
  return insertServiceRecord(input);
}

export async function updateService(rawInput: UpdateServiceInput): Promise<ServiceDTO> {
  const input = UpdateServiceInputSchema.parse(rawInput);
  const updated = await updateServiceRecord(input.organizationId, input.serviceId, {
    ...(input.name !== undefined ? { nome: input.name } : {}),
    ...(input.description !== undefined ? { descricao: input.description } : {}),
    ...(input.priceCents !== undefined ? { precoCentavos: input.priceCents } : {}),
    ...(input.durationMinutes !== undefined ? { duracaoMinutos: input.durationMinutes } : {}),
    ...(input.active !== undefined ? { ativo: input.active } : {}),
  });

  if (!updated) {
    throw new ServiceNotFoundError();
  }
  return updated;
}

export async function toggleServiceActive(
  organizationId: string,
  serviceId: string,
  active: boolean,
): Promise<ServiceDTO> {
  return updateService({ organizationId, serviceId, active });
}
