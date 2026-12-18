import { z } from "zod";

export const CustomerStageSchema = z.enum([
  "novo",
  "em_atendimento",
  "agendada",
  "recorrente",
  "inativa",
]);
export type CustomerStage = z.infer<typeof CustomerStageSchema>;

export const CustomerOriginSchema = z.enum(["chat_web", "whatsapp", "manual"]);
export type CustomerOrigin = z.infer<typeof CustomerOriginSchema>;

export const CustomerDTOSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  name: z.string(),
  phoneE164: z.string().nullable(),
  whatsappWaId: z.string().nullable(),
  email: z.string().nullable(),
  stage: CustomerStageSchema,
  origin: CustomerOriginSchema,
  tags: z.array(z.string()),
  notes: z.string(),
  lastMessageAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CustomerDTO = z.infer<typeof CustomerDTOSchema>;

export const CustomerSummaryDTOSchema = CustomerDTOSchema.extend({
  totalAppointments: z.number().int().nonnegative(),
  confirmedAppointments: z.number().int().nonnegative(),
  totalSpentCents: z.number().int().nonnegative(),
});
export type CustomerSummaryDTO = z.infer<typeof CustomerSummaryDTOSchema>;

export const CustomerDossierAppointmentSchema = z.object({
  id: z.string().uuid(),
  serviceId: z.string().uuid(),
  serviceName: z.string(),
  professionalId: z.string().uuid(),
  professionalName: z.string(),
  startIso: z.string(),
  endIso: z.string(),
  priceCents: z.number().int().nonnegative(),
  durationMinutes: z.number().int().positive(),
  status: z.enum(["confirmada", "cancelada"]),
  cancelledAtIso: z.string().nullable(),
  cancelledBy: z.enum(["cliente", "equipe", "sistema"]).nullable(),
  rescheduledFromId: z.string().uuid().nullable(),
});
export type CustomerDossierAppointmentDTO = z.infer<typeof CustomerDossierAppointmentSchema>;

export const CustomerDossierConversationSchema = z.object({
  id: z.string().uuid(),
  channel: z.enum(["web", "whatsapp"]),
  attendanceStatus: z.enum(["ia_ativa", "aguardando_humano", "humano_ativo", "encerrada"]),
  version: z.number().int().positive(),
  createdAtIso: z.string(),
  updatedAtIso: z.string(),
  lastMessagePreview: z.string().nullable(),
});
export type CustomerDossierConversationDTO = z.infer<typeof CustomerDossierConversationSchema>;

export const CustomerDossier360DTOSchema = z.object({
  customer: CustomerSummaryDTOSchema,
  appointments: z.array(CustomerDossierAppointmentSchema),
  conversations: z.array(CustomerDossierConversationSchema),
});
export type CustomerDossier360DTO = z.infer<typeof CustomerDossier360DTOSchema>;

export const ResolveOrUpsertCustomerInputSchema = z.object({
  organizationId: z.string().uuid(),
  name: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().min(8).max(32).optional(),
  whatsappWaId: z.string().trim().min(5).max(64).optional(),
  email: z.string().trim().email().optional(),
  origin: CustomerOriginSchema.optional().default("chat_web"),
  touchLastMessage: z.boolean().optional().default(true),
});
export type ResolveOrUpsertCustomerInput = z.input<typeof ResolveOrUpsertCustomerInputSchema>;

export const UpdateCustomerCrmInputSchema = z.object({
  organizationId: z.string().uuid(),
  customerId: z.string().uuid(),
  name: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(32).nullable().optional(),
  email: z.string().trim().email().nullable().optional(),
  stage: CustomerStageSchema.optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  notes: z.string().max(4000).optional(),
});
export type UpdateCustomerCrmInput = z.infer<typeof UpdateCustomerCrmInputSchema>;

export const CreateManualCustomerInputSchema = z.object({
  organizationId: z.string().uuid(),
  name: z.string().trim().min(1, "Informe o nome da cliente.").max(120),
  phone: z.string().trim().min(8, "Informe um telefone válido.").max(32),
  email: z.string().trim().email().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  notes: z.string().max(4000).optional().default(""),
});
export type CreateManualCustomerInput = z.input<typeof CreateManualCustomerInputSchema>;
