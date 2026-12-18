import { z } from "zod";

export const FindOffersInputSchema = z.object({
  organizationId: z.string().uuid(),
  conversationId: z.string().uuid(),
  serviceId: z.string().uuid().optional(),
  professionalId: z.string().uuid().optional(),
  maxBudgetCents: z.number().int().nonnegative().optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must follow YYYY-MM-DD format")
    .optional(),
  period: z.enum(["morning", "afternoon", "evening", "any"]).optional(),
  maxOffers: z.number().int().positive().max(100).optional(),
});

export type FindOffersInput = z.input<typeof FindOffersInputSchema>;

export const TimeSlotOfferStatusSchema = z.enum(["active", "invalidated", "confirmed", "expired"]);
export type TimeSlotOfferStatus = z.infer<typeof TimeSlotOfferStatusSchema>;

export const TimeSlotOfferDTOSchema = z.object({
  id: z.string().uuid(),
  conversationId: z.string().uuid(),
  organizationId: z.string().uuid(),
  serviceId: z.string().uuid(),
  serviceName: z.string().min(1),
  professionalId: z.string().uuid(),
  professionalName: z.string().min(1),
  startsAt: z.date(),
  endsAt: z.date(),
  presentedPriceCents: z.number().int().nonnegative(),
  presentedDurationMinutes: z.number().int().positive(),
  conversationVersion: z.number().int().positive(),
  status: TimeSlotOfferStatusSchema,
  invalidationReason: z.string().nullable(),
  createdAt: z.date(),
});

export type TimeSlotOfferDTO = z.infer<typeof TimeSlotOfferDTOSchema>;

export const ConfirmOfferInputSchema = z.object({
  organizationId: z.string().uuid(),
  conversationId: z.string().uuid(),
  offerId: z.string().uuid(),
  customerName: z.string().trim().min(1).max(120).optional().default("Chat guest"),
});

export type ConfirmOfferInput = z.input<typeof ConfirmOfferInputSchema>;

export const AppointmentStatusSchema = z.enum(["confirmed", "cancelled"]);
export type AppointmentStatus = z.infer<typeof AppointmentStatusSchema>;

export const AppointmentActorSchema = z.enum(["cliente", "equipe", "sistema"]);
export type AppointmentActor = z.infer<typeof AppointmentActorSchema>;

export const AppointmentDTOSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  offerId: z.string().uuid(),
  conversationId: z.string().uuid(),
  serviceId: z.string().uuid(),
  serviceName: z.string().min(1),
  professionalId: z.string().uuid(),
  professionalName: z.string().min(1),
  customerId: z.string().uuid().nullable().optional(),
  customerName: z.string().min(1),
  startsAt: z.date(),
  endsAt: z.date(),
  confirmedPriceCents: z.number().int().nonnegative(),
  confirmedDurationMinutes: z.number().int().positive(),
  status: AppointmentStatusSchema,
  cancelledAt: z.date().nullable().optional(),
  cancelledBy: AppointmentActorSchema.nullable().optional(),
  cancellationReason: z.string().nullable().optional(),
  rescheduledFromId: z.string().uuid().nullable().optional(),
  createdAt: z.date(),
});

export type AppointmentDTO = z.infer<typeof AppointmentDTOSchema>;

export const CancelAppointmentInputSchema = z.object({
  organizationId: z.string().uuid(),
  appointmentId: z.string().uuid(),
  actor: AppointmentActorSchema.default("cliente"),
  reason: z.string().trim().max(500).optional(),
  conversationId: z.string().uuid().optional(),
});
export type CancelAppointmentInput = z.input<typeof CancelAppointmentInputSchema>;

export const RescheduleAppointmentInputSchema = z.object({
  organizationId: z.string().uuid(),
  appointmentId: z.string().uuid(),
  targetOfferId: z.string().uuid(),
  actor: AppointmentActorSchema.default("cliente"),
  conversationId: z.string().uuid().optional(),
});
export type RescheduleAppointmentInput = z.input<typeof RescheduleAppointmentInputSchema>;

export type RescheduleAppointmentResult = {
  previousAppointment: AppointmentDTO;
  newAppointment: AppointmentDTO;
};

export const ListCustomerAppointmentsInputSchema = z.object({
  organizationId: z.string().uuid(),
  conversationId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  status: AppointmentStatusSchema.optional(),
});
export type ListCustomerAppointmentsInput = z.input<typeof ListCustomerAppointmentsInputSchema>;

export type ConfirmOfferResult = {
  outcome: "created" | "reused";
  appointment: AppointmentDTO;
};

export const ListAppointmentsInputSchema = z.object({
  organizationId: z.string().uuid(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  professionalId: z.string().uuid().optional(),
  status: AppointmentStatusSchema.optional().default("confirmed"),
});

export type ListAppointmentsInput = z.input<typeof ListAppointmentsInputSchema>;

export const GetConversationOffersInputSchema = z.object({
  organizationId: z.string().uuid(),
  conversationId: z.string().uuid(),
  activeOnly: z.boolean().optional().default(false),
});

export const AgendaQuerySchema = z.object({
  organizationSlug: z.string().trim().min(1).optional(),
  professionalId: z.string().uuid().optional(),
  status: AppointmentStatusSchema.optional().default("confirmed"),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must follow YYYY-MM-DD format")
    .optional(),
});

export type AgendaQueryInput = z.input<typeof AgendaQuerySchema>;

export type AgendaOrganizationDTO = {
  id: string;
  slug: string;
  name: string;
  timezone: string;
  role: string;
};

export type AgendaUserDTO = {
  id: string;
  name: string;
  email: string;
};

export type AgendaProfessionalDTO = {
  id: string;
  name: string;
  active: boolean;
};

export type AgendaServiceDTO = {
  id: string;
  name: string;
  priceCents: number;
  durationMinutes: number;
  active: boolean;
};

export type AgendaAppointmentDTO = {
  id: string;
  organizationId: string;
  offerId: string;
  conversationId: string;
  serviceId: string;
  serviceName: string;
  professionalId: string;
  professionalName: string;
  customerName: string;
  startsAt: string;
  endsAt: string;
  confirmedPriceCents: number;
  confirmedDurationMinutes: number;
  status: AppointmentStatus;
  createdAt: string;
};

export type AgendaResponseDTO = {
  organization: AgendaOrganizationDTO;
  user: AgendaUserDTO;
  professionals: AgendaProfessionalDTO[];
  services: AgendaServiceDTO[];
  appointments: AgendaAppointmentDTO[];
};
