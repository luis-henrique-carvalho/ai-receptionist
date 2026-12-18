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

export const ProfessionalWithDetailsDTOSchema = ProfessionalDTOSchema.extend({
  serviceIds: z.array(z.string().uuid()),
  weeklyAvailability: z.array(WeeklyAvailabilityDTOSchema),
});
export type ProfessionalWithDetailsDTO = z.infer<typeof ProfessionalWithDetailsDTOSchema>;

export const CreateProfessionalInputSchema = z.object({
  organizationId: z.string().uuid(),
  name: z.string().trim().min(2, "Informe o nome da profissional.").max(120),
  active: z.boolean().optional().default(true),
  serviceIds: z.array(z.string().uuid()).optional().default([]),
});
export type CreateProfessionalInput = z.input<typeof CreateProfessionalInputSchema>;

export const UpdateProfessionalInputSchema = z.object({
  organizationId: z.string().uuid(),
  professionalId: z.string().uuid(),
  name: z.string().trim().min(2).max(120).optional(),
  active: z.boolean().optional(),
});
export type UpdateProfessionalInput = z.infer<typeof UpdateProfessionalInputSchema>;

export const SetProfessionalServicesInputSchema = z.object({
  organizationId: z.string().uuid(),
  professionalId: z.string().uuid(),
  serviceIds: z.array(z.string().uuid()),
});
export type SetProfessionalServicesInput = z.infer<typeof SetProfessionalServicesInputSchema>;

export const WeeklyAvailabilitySlotInputSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: z.string().regex(/^\d{2}:\d{2}$/, "Formato HH:MM inválido."),
    endTime: z.string().regex(/^\d{2}:\d{2}$/, "Formato HH:MM inválido."),
  })
  .refine((slot) => slot.endTime > slot.startTime, {
    message: "Horário final deve ser maior que o inicial.",
  });

export const ReplaceWeeklyAvailabilityInputSchema = z.object({
  organizationId: z.string().uuid(),
  professionalId: z.string().uuid(),
  slots: z.array(WeeklyAvailabilitySlotInputSchema),
});
export type ReplaceWeeklyAvailabilityInput = z.infer<typeof ReplaceWeeklyAvailabilityInputSchema>;
