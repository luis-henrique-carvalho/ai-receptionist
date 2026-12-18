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
