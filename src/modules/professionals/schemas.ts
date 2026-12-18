import { z } from "zod";

export const ProfessionalDTOSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  name: z.string().min(1),
  active: z.boolean(),
});

export type ProfessionalDTO = z.infer<typeof ProfessionalDTOSchema>;

export const WeeklyAvailabilityDTOSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  professionalId: z.string().uuid(),
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
});

export type WeeklyAvailabilityDTO = z.infer<typeof WeeklyAvailabilityDTOSchema>;

export const ListProfessionalsInputSchema = z.object({
  organizationId: z.string().uuid(),
  serviceId: z.string().uuid().optional(),
  activeOnly: z.boolean().optional().default(true),
});

export type ListProfessionalsInput = z.input<typeof ListProfessionalsInputSchema>;

export const ListWeeklyAvailabilityInputSchema = z.object({
  organizationId: z.string().uuid(),
  professionalIds: z.array(z.string().uuid()),
});
