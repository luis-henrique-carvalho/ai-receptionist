import "server-only";

import { db } from "@/infrastructure/db";
import {
  findProfessionalById,
  findProfessionalServiceLinks,
  findProfessionalsByOrganization,
  findWeeklyAvailabilityByProfessionals,
  insertProfessionalRecord,
  replaceProfessionalServicesRecords,
  replaceWeeklyAvailabilityRecords,
  updateProfessionalRecord,
} from "./repository";
import {
  CreateProfessionalInputSchema,
  ListProfessionalsInputSchema,
  ListWeeklyAvailabilityInputSchema,
  ReplaceWeeklyAvailabilityInputSchema,
  SetProfessionalServicesInputSchema,
  UpdateProfessionalInputSchema,
  type CreateProfessionalInput,
  type ListProfessionalsInput,
  type ProfessionalDTO,
  type ProfessionalWithDetailsDTO,
  type ReplaceWeeklyAvailabilityInput,
  type SetProfessionalServicesInput,
  type UpdateProfessionalInput,
  type WeeklyAvailabilityDTO,
} from "./schemas";

export class ProfessionalNotFoundError extends Error {
  readonly code = "PROFESSIONAL_NOT_FOUND" as const;
  readonly status = 404 as const;

  constructor(message = "Profissional não encontrada neste estabelecimento.") {
    super(message);
    this.name = "ProfessionalNotFoundError";
  }
}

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

export async function listProfessionalsWithDetails(
  organizationId: string,
): Promise<ProfessionalWithDetailsDTO[]> {
  const professionals = await findProfessionalsByOrganization(organizationId, {
    activeOnly: false,
  });
  if (professionals.length === 0) {
    return [];
  }

  const ids = professionals.map((p) => p.id);
  const [links, availabilities] = await Promise.all([
    findProfessionalServiceLinks(organizationId, ids),
    findWeeklyAvailabilityByProfessionals(organizationId, ids),
  ]);

  return professionals.map((prof) => ({
    ...prof,
    serviceIds: links.filter((l) => l.professionalId === prof.id).map((l) => l.serviceId),
    weeklyAvailability: availabilities.filter((a) => a.professionalId === prof.id),
  }));
}

export async function createProfessional(
  rawInput: CreateProfessionalInput,
): Promise<ProfessionalWithDetailsDTO> {
  const input = CreateProfessionalInputSchema.parse(rawInput);

  return db.transaction(async (tx) => {
    const created = await insertProfessionalRecord(
      input.organizationId,
      input.name,
      input.active,
      tx,
    );
    const serviceIds =
      input.serviceIds.length > 0
        ? await replaceProfessionalServicesRecords(
            input.organizationId,
            created.id,
            input.serviceIds,
            tx,
          )
        : [];

    return {
      ...created,
      serviceIds,
      weeklyAvailability: [],
    };
  });
}

export async function updateProfessional(
  rawInput: UpdateProfessionalInput,
): Promise<ProfessionalDTO> {
  const input = UpdateProfessionalInputSchema.parse(rawInput);
  const updated = await updateProfessionalRecord(input.organizationId, input.professionalId, {
    ...(input.name !== undefined ? { nome: input.name } : {}),
    ...(input.active !== undefined ? { ativa: input.active } : {}),
  });

  if (!updated) {
    throw new ProfessionalNotFoundError();
  }
  return updated;
}

export async function setProfessionalServices(
  rawInput: SetProfessionalServicesInput,
): Promise<string[]> {
  const input = SetProfessionalServicesInputSchema.parse(rawInput);
  const existing = await findProfessionalById(input.organizationId, input.professionalId);
  if (!existing) {
    throw new ProfessionalNotFoundError();
  }

  return db.transaction(async (tx) =>
    replaceProfessionalServicesRecords(
      input.organizationId,
      input.professionalId,
      input.serviceIds,
      tx,
    ),
  );
}

export async function replaceWeeklyAvailability(
  rawInput: ReplaceWeeklyAvailabilityInput,
): Promise<WeeklyAvailabilityDTO[]> {
  const input = ReplaceWeeklyAvailabilityInputSchema.parse(rawInput);
  const existing = await findProfessionalById(input.organizationId, input.professionalId);
  if (!existing) {
    throw new ProfessionalNotFoundError();
  }

  return db.transaction(async (tx) =>
    replaceWeeklyAvailabilityRecords(input.organizationId, input.professionalId, input.slots, tx),
  );
}
