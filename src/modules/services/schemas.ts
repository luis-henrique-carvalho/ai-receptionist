import { z } from "zod";

export const ServiceDTOSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  name: z.string().min(1),
  description: z.string(),
  priceCents: z.number().int().nonnegative(),
  durationMinutes: z.number().int().positive(),
  active: z.boolean(),
});

export type ServiceDTO = z.infer<typeof ServiceDTOSchema>;

export const ListServicesInputSchema = z.object({
  organizationId: z.string().uuid(),
  maxBudgetCents: z.number().int().nonnegative().optional(),
  searchTerm: z.string().trim().optional(),
  activeOnly: z.boolean().optional().default(true),
});

export type ListServicesInput = z.input<typeof ListServicesInputSchema>;

export const GetServiceByIdInputSchema = z.object({
  organizationId: z.string().uuid(),
  serviceId: z.string().uuid(),
});
