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

export const AppointmentDTOSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  offerId: z.string().uuid(),
  conversationId: z.string().uuid(),
  serviceId: z.string().uuid(),
  serviceName: z.string().min(1),
  professionalId: z.string().uuid(),
  professionalName: z.string().min(1),
  customerName: z.string().min(1),
  startsAt: z.date(),
  endsAt: z.date(),
  confirmedPriceCents: z.number().int().nonnegative(),
  confirmedDurationMinutes: z.number().int().positive(),
  status: AppointmentStatusSchema,
  createdAt: z.date(),
});

export type AppointmentDTO = z.infer<typeof AppointmentDTOSchema>;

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
