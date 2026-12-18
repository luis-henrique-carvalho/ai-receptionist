import { z } from "zod";

export const OrganizationDTOSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().min(1),
  name: z.string().min(1),
  timezone: z.string().min(1),
});

export type OrganizationDTO = z.infer<typeof OrganizationDTOSchema>;

export const GetOrganizationBySlugInputSchema = z.object({
  slug: z.string().trim().min(1),
});

export const GetOrganizationByIdInputSchema = z.object({
  id: z.string().uuid(),
});

export const AIConfigurationDTOSchema = z.object({
  organizationId: z.string().uuid(),
  toneOfVoice: z.string(),
  extraInstructions: z.string(),
  minCancelNoticeHours: z.number().int().nonnegative(),
  minRescheduleNoticeHours: z.number().int().nonnegative(),
  humanPauseHours: z.number().int().positive(),
  debounceSeconds: z.number().int().nonnegative(),
  allowAiCancellation: z.boolean(),
  allowAiReschedule: z.boolean(),
  preferredModel: z.string().nullable(),
  updatedAt: z.string(),
});

export type AIConfigurationDTO = z.infer<typeof AIConfigurationDTOSchema>;

export const UpsertAIConfigurationInputSchema = z.object({
  organizationId: z.string().uuid(),
  toneOfVoice: z.string().trim().min(2).max(160).optional(),
  extraInstructions: z.string().max(4000).optional(),
  minCancelNoticeHours: z.number().int().min(0).max(720).optional(),
  minRescheduleNoticeHours: z.number().int().min(0).max(720).optional(),
  humanPauseHours: z.number().int().min(1).max(168).optional(),
  debounceSeconds: z.number().int().min(0).max(60).optional(),
  allowAiCancellation: z.boolean().optional(),
  allowAiReschedule: z.boolean().optional(),
  preferredModel: z.string().trim().max(80).nullable().optional(),
});

export type UpsertAIConfigurationInput = z.infer<typeof UpsertAIConfigurationInputSchema>;
