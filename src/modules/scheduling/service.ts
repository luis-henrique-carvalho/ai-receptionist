import "server-only";

import type { StaffMembershipDTO, StaffUserDTO } from "@/modules/auth/schemas";
import { getConversation } from "@/modules/conversations/service";
import { getOrganizationById } from "@/modules/organizations/service";
import type { ProfessionalDTO } from "@/modules/professionals/schemas";
import { listProfessionals, listWeeklyAvailability } from "@/modules/professionals/service";
import type { ServiceDTO } from "@/modules/services/schemas";
import { getServiceById, listServices } from "@/modules/services/service";
import { SchedulingDomainError } from "./errors";
import {
  executeTransactionalCancellation,
  executeTransactionalOfferConfirmation,
  executeTransactionalReschedule,
  findAppointmentsByCustomerOrConversation,
  findAppointmentsByOrganization,
  findConfirmedAppointmentsInRange,
  findOffersByConversation,
  insertTimeSlotOffers,
} from "./repository";
import {
  addDaysToLocalDate,
  calculateAvailableSlots,
  convertLocalToUtc,
  getLocalPartsInTimezone,
  type AvailableSlot,
} from "./rules";
import {
  AgendaQuerySchema,
  CancelAppointmentInputSchema,
  ConfirmOfferInputSchema,
  FindOffersInputSchema,
  GetConversationOffersInputSchema,
  ListAppointmentsInputSchema,
  ListCustomerAppointmentsInputSchema,
  RescheduleAppointmentInputSchema,
  type AgendaResponseDTO,
  type AppointmentDTO,
  type AppointmentStatus,
  type CancelAppointmentInput,
  type ConfirmOfferInput,
  type ConfirmOfferResult,
  type FindOffersInput,
  type ListAppointmentsInput,
  type ListCustomerAppointmentsInput,
  type RescheduleAppointmentInput,
  type RescheduleAppointmentResult,
  type TimeSlotOfferDTO,
} from "./schemas";

const DEFAULT_HORIZON_DAYS = 7;

/**
 * Checks real agenda availability for the organization and persists time slot offers linked to the conversation version.
 */
export async function findAndCreateOffers(
  input: FindOffersInput,
  options?: { now?: Date },
): Promise<TimeSlotOfferDTO[]> {
  const parsed = FindOffersInputSchema.parse(input);
  const now = options?.now ?? new Date();

  const [organization, conversation] = await Promise.all([
    getOrganizationById(parsed.organizationId),
    getConversation(parsed.organizationId, parsed.conversationId),
  ]);

  if (!conversation) {
    throw new SchedulingDomainError(
      "CONVERSATION_NOT_FOUND",
      "Conversation not found for this organization.",
    );
  }

  const serviceId = parsed.serviceId ?? conversation.preferences.serviceId;
  const professionalId = parsed.professionalId ?? conversation.preferences.professionalId;
  const maxBudgetCents = parsed.maxBudgetCents ?? conversation.preferences.maxBudgetCents;
  const date = parsed.date ?? conversation.preferences.date;
  const period = parsed.period ?? conversation.preferences.period ?? "any";

  let targetServices: ServiceDTO[];
  if (serviceId) {
    const service = await getServiceById(parsed.organizationId, serviceId);
    if (!service || !service.active) {
      throw new SchedulingDomainError(
        "SERVICE_NOT_FOUND",
        "Service not found or inactive for this organization.",
      );
    }

    if (maxBudgetCents !== undefined && service.priceCents > maxBudgetCents) {
      return [];
    }

    targetServices = [service];
  } else {
    targetServices = await listServices({
      organizationId: parsed.organizationId,
      maxBudgetCents,
      activeOnly: true,
    });
    if (targetServices.length === 0) {
      return [];
    }
  }

  if (professionalId) {
    const activeProfessionals = await listProfessionals({
      organizationId: parsed.organizationId,
      activeOnly: true,
    });
    if (!activeProfessionals.some((prof) => prof.id === professionalId)) {
      throw new SchedulingDomainError(
        "PROFESSIONAL_NOT_ELIGIBLE",
        "Professional not found or inactive in this organization.",
      );
    }
  }

  const serviceProfessionalPairs: Array<{
    service: ServiceDTO;
    professionals: ProfessionalDTO[];
  }> = [];

  for (const service of targetServices) {
    const eligible = await listProfessionals({
      organizationId: parsed.organizationId,
      serviceId: service.id,
      activeOnly: true,
    });

    if (professionalId) {
      const filtered = eligible.filter((prof) => prof.id === professionalId);
      if (filtered.length === 0) {
        if (serviceId) {
          throw new SchedulingDomainError(
            "PROFESSIONAL_NOT_ELIGIBLE",
            "Selected professional is not eligible to perform this service.",
          );
        }
        continue;
      }
      serviceProfessionalPairs.push({ service, professionals: filtered });
    } else if (eligible.length > 0) {
      serviceProfessionalPairs.push({ service, professionals: eligible });
    }
  }

  if (serviceProfessionalPairs.length === 0) {
    if (professionalId) {
      throw new SchedulingDomainError(
        "PROFESSIONAL_NOT_ELIGIBLE",
        "Selected professional has no eligible services matching the requested filters.",
      );
    }
    return [];
  }

  const uniqueProfessionalIds = Array.from(
    new Set(serviceProfessionalPairs.flatMap((pair) => pair.professionals.map((prof) => prof.id))),
  );

  const timezone = organization.timezone;
  const windowStartDate = date ?? getLocalPartsInTimezone(now, timezone).localDate;
  const windowEndDate = date
    ? addDaysToLocalDate(date, 1)
    : addDaysToLocalDate(windowStartDate, DEFAULT_HORIZON_DAYS);

  const rangeStartUtc = convertLocalToUtc(windowStartDate, "00:00", timezone);
  const rangeEndUtc = convertLocalToUtc(windowEndDate, "00:00", timezone);

  const [availabilities, confirmedAppointments] = await Promise.all([
    listWeeklyAvailability(parsed.organizationId, uniqueProfessionalIds),
    findConfirmedAppointmentsInRange(
      parsed.organizationId,
      uniqueProfessionalIds,
      rangeStartUtc,
      rangeEndUtc,
    ),
  ]);

  const allSlots: AvailableSlot[] = [];
  for (const pair of serviceProfessionalPairs) {
    const slotsForService = calculateAvailableSlots({
      professionals: pair.professionals,
      availabilities,
      confirmedAppointments,
      service: pair.service,
      timezone,
      now,
      date,
      period,
      horizonDays: DEFAULT_HORIZON_DAYS,
    });
    allSlots.push(...slotsForService);
  }

  allSlots.sort((a, b) => {
    const startDiff = a.startsAt.getTime() - b.startsAt.getTime();
    if (startDiff !== 0) {
      return startDiff;
    }
    const priceDiff = a.priceCents - b.priceCents;
    if (priceDiff !== 0) {
      return priceDiff;
    }
    return a.professionalName.localeCompare(b.professionalName, "en");
  });

  const selectedSlots =
    parsed.maxOffers !== undefined ? allSlots.slice(0, parsed.maxOffers) : allSlots;

  return insertTimeSlotOffers(
    parsed.organizationId,
    conversation.id,
    conversation.version,
    selectedSlots,
  );
}

/**
 * Confirms a specific time slot offer using the transactional, idempotent, concurrency-safe protocol.
 */
export async function confirmOffer(
  input: ConfirmOfferInput,
  options?: { now?: Date },
): Promise<ConfirmOfferResult> {
  const parsed = ConfirmOfferInputSchema.parse(input);
  const now = options?.now ?? new Date();

  return executeTransactionalOfferConfirmation({
    organizationId: parsed.organizationId,
    conversationId: parsed.conversationId,
    offerId: parsed.offerId,
    customerName: parsed.customerName,
    now,
  });
}

/**
 * Lists appointments for an organization within the specified filters.
 */
export async function listAppointments(input: ListAppointmentsInput): Promise<AppointmentDTO[]> {
  const parsed = ListAppointmentsInputSchema.parse(input);
  return findAppointmentsByOrganization({
    organizationId: parsed.organizationId,
    startDate: parsed.startDate,
    endDate: parsed.endDate,
    professionalId: parsed.professionalId,
    status: parsed.status,
  });
}

/**
 * Retrieves time slot offers generated for a conversation within an organization.
 */
export async function getConversationOffers(
  organizationId: string,
  conversationId: string,
  options: { activeOnly?: boolean } = {},
): Promise<TimeSlotOfferDTO[]> {
  const parsed = GetConversationOffersInputSchema.parse({
    organizationId,
    conversationId,
    activeOnly: options.activeOnly,
  });
  return findOffersByConversation(parsed.organizationId, parsed.conversationId, {
    activeOnly: parsed.activeOnly,
  });
}

/**
 * Loads the serialized staff agenda payload for an already-authorized organization membership.
 */
export async function getOrganizationAgenda(params: {
  organization: StaffMembershipDTO;
  user: StaffUserDTO;
  filters?: {
    professionalId?: string;
    status?: AppointmentStatus;
    date?: string;
  };
}): Promise<AgendaResponseDTO> {
  const parsedFilters = AgendaQuerySchema.parse({
    organizationSlug: params.organization.organizationSlug,
    professionalId: params.filters?.professionalId,
    status: params.filters?.status,
    date: params.filters?.date,
  });

  let startDate: Date | undefined;
  let endDate: Date | undefined;
  if (parsedFilters.date) {
    startDate = convertLocalToUtc(parsedFilters.date, "00:00", params.organization.timezone);
    const nextLocalDate = addDaysToLocalDate(parsedFilters.date, 1);
    endDate = convertLocalToUtc(nextLocalDate, "00:00", params.organization.timezone);
  }

  const [professionals, services, appointments] = await Promise.all([
    listProfessionals({
      organizationId: params.organization.organizationId,
      activeOnly: true,
    }),
    listServices({
      organizationId: params.organization.organizationId,
      activeOnly: true,
    }),
    listAppointments({
      organizationId: params.organization.organizationId,
      professionalId: parsedFilters.professionalId,
      status: parsedFilters.status,
      startDate,
      endDate,
    }),
  ]);

  return {
    organization: {
      id: params.organization.organizationId,
      slug: params.organization.organizationSlug,
      name: params.organization.organizationName,
      timezone: params.organization.timezone,
      role: params.organization.role,
    },
    user: {
      id: params.user.id,
      name: params.user.name,
      email: params.user.email,
    },
    professionals: professionals.map((prof) => ({
      id: prof.id,
      name: prof.name,
      active: prof.active,
    })),
    services: services.map((service) => ({
      id: service.id,
      name: service.name,
      priceCents: service.priceCents,
      durationMinutes: service.durationMinutes,
      active: service.active,
    })),
    appointments: appointments.map((appointment) => ({
      id: appointment.id,
      organizationId: appointment.organizationId,
      offerId: appointment.offerId,
      conversationId: appointment.conversationId,
      serviceId: appointment.serviceId,
      serviceName: appointment.serviceName,
      professionalId: appointment.professionalId,
      professionalName: appointment.professionalName,
      customerName: appointment.customerName,
      startsAt: appointment.startsAt.toISOString(),
      endsAt: appointment.endsAt.toISOString(),
      confirmedPriceCents: appointment.confirmedPriceCents,
      confirmedDurationMinutes: appointment.confirmedDurationMinutes,
      status: appointment.status,
      createdAt: appointment.createdAt.toISOString(),
    })),
  };
}

/**
 * Cancels an existing appointment after validating ownership and notice policy.
 */
export async function cancelAppointment(
  input: CancelAppointmentInput,
  options?: { now?: Date },
): Promise<AppointmentDTO> {
  const parsed = CancelAppointmentInputSchema.parse(input);
  const now = options?.now ?? new Date();

  return executeTransactionalCancellation({
    organizationId: parsed.organizationId,
    appointmentId: parsed.appointmentId,
    actor: parsed.actor,
    reason: parsed.reason,
    conversationId: parsed.conversationId,
    now,
  });
}

/**
 * Atomically reschedules an appointment to a new valid time slot offer.
 */
export async function rescheduleAppointment(
  input: RescheduleAppointmentInput,
  options?: { now?: Date },
): Promise<RescheduleAppointmentResult> {
  const parsed = RescheduleAppointmentInputSchema.parse(input);
  const now = options?.now ?? new Date();

  return executeTransactionalReschedule({
    organizationId: parsed.organizationId,
    appointmentId: parsed.appointmentId,
    targetOfferId: parsed.targetOfferId,
    actor: parsed.actor,
    conversationId: parsed.conversationId,
    now,
  });
}

/**
 * Lists appointments belonging to a conversation or customer within an organization.
 */
export async function listCustomerAppointments(
  input: ListCustomerAppointmentsInput,
): Promise<AppointmentDTO[]> {
  const parsed = ListCustomerAppointmentsInputSchema.parse(input);
  if (!parsed.conversationId && !parsed.customerId) {
    return [];
  }

  return findAppointmentsByCustomerOrConversation({
    organizationId: parsed.organizationId,
    conversationId: parsed.conversationId,
    customerId: parsed.customerId,
    status: parsed.status,
  });
}
