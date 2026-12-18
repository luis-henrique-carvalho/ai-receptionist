import { z } from "zod";

export const LoginFormSchema = z.object({
  email: z.string().trim().min(1, "Informe seu e-mail.").email("Informe um e-mail válido."),
  password: z.string().min(1, "Informe sua senha."),
});

export const LoginInputSchema = LoginFormSchema;
export type LoginFormValues = z.infer<typeof LoginFormSchema>;

export const StaffMembershipDTOSchema = z.object({
  organizationId: z.string().uuid(),
  authOrganizationId: z.string().nullable(),
  organizationSlug: z.string().min(1),
  organizationName: z.string().min(1),
  timezone: z.string().min(1),
  role: z.string().min(1),
});

export type StaffMembershipDTO = z.infer<typeof StaffMembershipDTOSchema>;

export const StaffUserDTOSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.string().email(),
});

export type StaffUserDTO = z.infer<typeof StaffUserDTOSchema>;

export const StaffSessionContextDTOSchema = z.object({
  user: StaffUserDTOSchema,
  session: z.object({
    id: z.string().min(1),
    expiresAt: z.date(),
    activeOrganizationId: z.string().nullable(),
  }),
  memberships: z.array(StaffMembershipDTOSchema),
});

export type StaffSessionContextDTO = z.infer<typeof StaffSessionContextDTOSchema>;

export type AuthorizedStaffOrganizationContext = StaffSessionContextDTO & {
  organization: StaffMembershipDTO;
};
