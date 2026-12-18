import { z } from "zod";
import type { RastroTurno } from "@/db/schema";

export const ToolTimePeriodSchema = z.enum(["morning", "afternoon", "evening", "any"]);

export const ListServicesToolSchema = z.object({
  maxBudgetCents: z.number().int().nonnegative().optional(),
  searchTerm: z.string().trim().min(1).optional(),
});

export type ListServicesToolInput = z.infer<typeof ListServicesToolSchema>;

export const ListProfessionalsToolSchema = z.object({
  serviceId: z.string().uuid().optional(),
});

export type ListProfessionalsToolInput = z.infer<typeof ListProfessionalsToolSchema>;

export const UpdatePreferencesToolSchema = z.object({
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
  period: ToolTimePeriodSchema.nullable().optional(),
  mode: z.enum(["merge", "replace"]).optional().default("merge"),
});

export type UpdatePreferencesToolInput = z.input<typeof UpdatePreferencesToolSchema>;

export const CheckAvailabilityToolSchema = z.object({
  serviceId: z.string().uuid().optional(),
  professionalId: z.string().uuid().optional(),
  maxBudgetCents: z.number().int().nonnegative().optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must follow YYYY-MM-DD format")
    .optional(),
  period: ToolTimePeriodSchema.optional(),
  maxOffers: z.number().int().positive().max(12).optional().default(6),
});

export type CheckAvailabilityToolInput = z.input<typeof CheckAvailabilityToolSchema>;

export const GetServiceDetailsToolSchema = z.object({
  serviceId: z.string().uuid(),
});
export type GetServiceDetailsToolInput = z.infer<typeof GetServiceDetailsToolSchema>;

export const SearchKnowledgeBaseToolSchema = z.object({
  query: z.string().trim().min(2).max(300),
  limit: z.number().int().min(1).max(6).optional().default(3),
});
export type SearchKnowledgeBaseToolInput = z.input<typeof SearchKnowledgeBaseToolSchema>;

export const TransferToHumanToolSchema = z.object({
  reason: z.string().trim().min(3).max(400),
});
export type TransferToHumanToolInput = z.infer<typeof TransferToHumanToolSchema>;

export const ListMyAppointmentsToolSchema = z.object({
  status: z.enum(["confirmed", "cancelled", "all"]).optional().default("confirmed"),
});
export type ListMyAppointmentsToolInput = z.input<typeof ListMyAppointmentsToolSchema>;

export const RunReceptionistTurnInputSchema = z.object({
  organizationId: z.string().uuid(),
  conversationId: z.string().uuid(),
  message: z.string().trim().min(1).max(2000),
  referenceNow: z.coerce.date().optional(),
});

export type RunReceptionistTurnInput = z.input<typeof RunReceptionistTurnInputSchema>;

export type ToolCallTrace = RastroTurno["ferramentas"][number];

export type ReceptionistTurnResult = {
  reply: string;
  offerIds: string[];
  trace: RastroTurno;
};
