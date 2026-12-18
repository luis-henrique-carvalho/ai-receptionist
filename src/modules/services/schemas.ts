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

export const CreateServiceInputSchema = z.object({
  organizationId: z.string().uuid(),
  name: z.string().trim().min(2, "Informe o nome do serviço.").max(120),
  description: z.string().trim().max(1000).optional().default(""),
  priceCents: z.number().int().min(0, "O preço não pode ser negativo."),
  durationMinutes: z.number().int().min(5, "A duração mínima é 5 minutos.").max(480),
  active: z.boolean().optional().default(true),
});
export type CreateServiceInput = z.input<typeof CreateServiceInputSchema>;

export const UpdateServiceInputSchema = z.object({
  organizationId: z.string().uuid(),
  serviceId: z.string().uuid(),
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(1000).optional(),
  priceCents: z.number().int().min(0).optional(),
  durationMinutes: z.number().int().min(5).max(480).optional(),
  active: z.boolean().optional(),
});
export type UpdateServiceInput = z.infer<typeof UpdateServiceInputSchema>;
