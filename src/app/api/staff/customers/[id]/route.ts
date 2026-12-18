import { NextResponse } from "next/server";
import { z } from "zod";
import { handleStaffRouteError, parseJsonBody } from "@/modules/auth/http";
import { requireStaffOrganizationAccess } from "@/modules/auth/service";
import { CustomerStageSchema } from "@/modules/customers/schemas";
import { getCustomerDossier360, updateCustomerCrmFields } from "@/modules/customers/service";

const PatchCustomerBodySchema = z.object({
  organizationSlug: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(32).nullable().optional(),
  email: z.string().trim().email().nullable().optional(),
  stage: CustomerStageSchema.optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  notes: z.string().max(4000).optional(),
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const customerId = z.string().uuid().parse(id);
    const url = new URL(request.url);
    const organizationSlug = url.searchParams.get("organizationSlug") || undefined;
    const access = await requireStaffOrganizationAccess(request.headers, organizationSlug);
    const dossier = await getCustomerDossier360(access.organization.organizationId, customerId);
    return NextResponse.json(dossier, { status: 200 });
  } catch (error) {
    return handleStaffRouteError(error, "GET /api/staff/customers/[id]");
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const customerId = z.string().uuid().parse(id);
    const raw = await parseJsonBody(request);
    const body = PatchCustomerBodySchema.parse(raw);
    const access = await requireStaffOrganizationAccess(request.headers, body.organizationSlug);
    const customer = await updateCustomerCrmFields({
      organizationId: access.organization.organizationId,
      customerId,
      name: body.name,
      phone: body.phone,
      email: body.email,
      stage: body.stage,
      tags: body.tags,
      notes: body.notes,
    });
    return NextResponse.json({ customer }, { status: 200 });
  } catch (error) {
    return handleStaffRouteError(error, "PATCH /api/staff/customers/[id]");
  }
}
