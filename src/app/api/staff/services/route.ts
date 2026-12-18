import { NextResponse } from "next/server";
import { z } from "zod";
import { handleStaffRouteError, parseJsonBody } from "@/modules/auth/http";
import { requireStaffOrganizationAccess } from "@/modules/auth/service";
import { createService, listServices, updateService } from "@/modules/services/service";

const CreateServiceBodySchema = z.object({
  organizationSlug: z.string().trim().min(1).optional(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional().default(""),
  priceCents: z.number().int().min(0),
  durationMinutes: z.number().int().min(5).max(480),
  active: z.boolean().optional().default(true),
});

const PatchServiceBodySchema = z.object({
  organizationSlug: z.string().trim().min(1).optional(),
  serviceId: z.string().uuid(),
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(1000).optional(),
  priceCents: z.number().int().min(0).optional(),
  durationMinutes: z.number().int().min(5).max(480).optional(),
  active: z.boolean().optional(),
});

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const organizationSlug = url.searchParams.get("organizationSlug") || undefined;
    const access = await requireStaffOrganizationAccess(request.headers, organizationSlug);
    const services = await listServices({
      organizationId: access.organization.organizationId,
      activeOnly: false,
    });
    return NextResponse.json({ services }, { status: 200 });
  } catch (error) {
    return handleStaffRouteError(error, "GET /api/staff/services");
  }
}

export async function POST(request: Request) {
  try {
    const raw = await parseJsonBody(request);
    const body = CreateServiceBodySchema.parse(raw);
    const access = await requireStaffOrganizationAccess(request.headers, body.organizationSlug);
    const service = await createService({
      organizationId: access.organization.organizationId,
      name: body.name,
      description: body.description,
      priceCents: body.priceCents,
      durationMinutes: body.durationMinutes,
      active: body.active,
    });
    return NextResponse.json({ service }, { status: 201 });
  } catch (error) {
    return handleStaffRouteError(error, "POST /api/staff/services");
  }
}

export async function PATCH(request: Request) {
  try {
    const raw = await parseJsonBody(request);
    const body = PatchServiceBodySchema.parse(raw);
    const access = await requireStaffOrganizationAccess(request.headers, body.organizationSlug);
    const service = await updateService({
      organizationId: access.organization.organizationId,
      serviceId: body.serviceId,
      name: body.name,
      description: body.description,
      priceCents: body.priceCents,
      durationMinutes: body.durationMinutes,
      active: body.active,
    });
    return NextResponse.json({ service }, { status: 200 });
  } catch (error) {
    return handleStaffRouteError(error, "PATCH /api/staff/services");
  }
}
