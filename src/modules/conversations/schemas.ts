import { z } from "zod";
import type { RastroTurno } from "@/db/schema";
import type { OrganizationDTO } from "@/modules/organizations/schemas";
import type { AppointmentStatus, TimeSlotOfferStatus } from "@/modules/scheduling/schemas";

export const TimePeriodPreferenceSchema = z.enum(["morning", "afternoon", "evening", "any"]);
export type TimePeriodPreference = z.infer<typeof TimePeriodPreferenceSchema>;

export const ConversationPreferencesSchema = z.object({
  serviceId: z.string().uuid().optional(),
  serviceName: z.string().trim().min(1).optional(),
  professionalId: z.string().uuid().optional(),
  professionalName: z.string().trim().min(1).optional(),
  maxBudgetCents: z.number().int().nonnegative().optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must follow YYYY-MM-DD format")
    .optional(),
  period: TimePeriodPreferenceSchema.optional(),
});

export type ConversationPreferences = z.infer<typeof ConversationPreferencesSchema>;

export const ConversationPreferencesPatchSchema = z.object({
  serviceId: z.string().uuid().nullable().optional(),
  serviceName: z.string().trim().min(1).nullable().optional(),
  professionalId: z.string().uuid().nullable().optional(),
  professionalName: z.string().trim().min(1).nullable().optional(),
  maxBudgetCents: z.number().int().nonnegative().nullable().optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must follow YYYY-MM-DD format")
    .nullable()
    .optional(),
  period: TimePeriodPreferenceSchema.nullable().optional(),
});

export type ConversationPreferencesPatch = z.infer<typeof ConversationPreferencesPatchSchema>;

export const ConversationDTOSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  customerId: z.string().uuid().nullable().optional(),
  channel: z.enum(["web", "whatsapp"]).optional(),
  attendanceStatus: z
    .enum(["ia_ativa", "aguardando_humano", "humano_ativo", "encerrada"])
    .optional(),
  handoffReason: z.string().nullable().optional(),
  preferences: ConversationPreferencesSchema,
  version: z.number().int().positive(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export type ConversationDTO = z.infer<typeof ConversationDTOSchema>;

export const MessageRoleSchema = z.enum(["customer", "assistant"]);
export type MessageRole = z.infer<typeof MessageRoleSchema>;

export const MessageDTOSchema = z.object({
  id: z.string().uuid(),
  conversationId: z.string().uuid(),
  organizationId: z.string().uuid(),
  role: MessageRoleSchema,
  content: z.string(),
  offerIds: z.array(z.string().uuid()).nullable(),
  trace: z.custom<RastroTurno>().nullable(),
  createdAt: z.date(),
});

export type MessageDTO = z.infer<typeof MessageDTOSchema>;

export type ConversationWithMessagesDTO = ConversationDTO & {
  messages: MessageDTO[];
};

export const CreateConversationInputSchema = z.object({
  organizationId: z.string().uuid(),
  preferences: ConversationPreferencesSchema.optional().default({}),
});

export type CreateConversationInput = z.input<typeof CreateConversationInputSchema>;

export const GetConversationInputSchema = z.object({
  organizationId: z.string().uuid(),
  conversationId: z.string().uuid(),
});

export const RecordMessageInputSchema = z.object({
  organizationId: z.string().uuid(),
  conversationId: z.string().uuid(),
  role: MessageRoleSchema,
  content: z.string().trim().min(1),
  offerIds: z.array(z.string().uuid()).nullable().optional().default(null),
  trace: z.custom<RastroTurno>().nullable().optional().default(null),
});

export type RecordMessageInput = z.input<typeof RecordMessageInputSchema>;

export const UpdateConversationPreferencesInputSchema = z.object({
  organizationId: z.string().uuid(),
  conversationId: z.string().uuid(),
  preferences: ConversationPreferencesPatchSchema,
  mode: z.enum(["merge", "replace"]).optional().default("merge"),
});

export type UpdateConversationPreferencesInput = z.input<
  typeof UpdateConversationPreferencesInputSchema
>;

export type UpdateConversationPreferencesResult = {
  conversation: ConversationDTO;
  invalidatedOfferIds: string[];
  versionIncremented: boolean;
};

export type SerializedConversationDTO = {
  id: string;
  organizationId: string;
  customerId?: string | null;
  channel?: "web" | "whatsapp";
  attendanceStatus?: "ia_ativa" | "aguardando_humano" | "humano_ativo" | "encerrada";
  handoffReason?: string | null;
  preferences: ConversationPreferences;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type SerializedMessageDTO = {
  id: string;
  conversationId: string;
  organizationId: string;
  role: MessageRole;
  content: string;
  offerIds: string[] | null;
  trace: RastroTurno | null;
  createdAt: string;
};

export type SerializedTimeSlotOfferDTO = {
  id: string;
  conversationId: string;
  organizationId: string;
  serviceId: string;
  serviceName: string;
  professionalId: string;
  professionalName: string;
  startsAt: string;
  endsAt: string;
  presentedPriceCents: number;
  presentedDurationMinutes: number;
  conversationVersion: number;
  status: TimeSlotOfferStatus;
  invalidationReason: string | null;
  createdAt: string;
};

export type SerializedAppointmentDTO = {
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

export type CatalogServiceSummaryDTO = {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  durationMinutes: number;
};

export type ChatStateDTO = {
  organization: OrganizationDTO;
  conversation: SerializedConversationDTO | null;
  messages: SerializedMessageDTO[];
  offers: SerializedTimeSlotOfferDTO[];
  appointments: SerializedAppointmentDTO[];
  catalogSummary: CatalogServiceSummaryDTO[];
};
