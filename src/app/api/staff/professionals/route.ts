import { NextResponse } from "next/server";
import { z } from "zod";
import { handleStaffRouteError, parseJsonBody } from "@/modules/auth/http";
import { requireStaffOrganizationAccess } from "@/modules/auth/service";
import { WeeklyAvailabilitySlotInputSchema } from "@/modules/professionals/schemas";
import {
  createProfessional,
  listProfessionalsWithDetails,
  replaceWeeklyAvailability,
  setProfessionalServices,
  updateProfessional,
} from "@/modules/professionals/service";

const CreateProfessionalBodySchema = z.object({
  organizationSlug: z.string().trim().min(1).optional(),
  name: z.string().trim().min(2).max(120),
  active: z.boolean().optional().default(true),
  serviceIds: z.array(z.string().uuid()).optional().default([]),
});

const PatchProfessionalBodySchema = z.object({
  organizationSlug: z.string().trim().min(1).optional(),
  professionalId: z.string().uuid(),
  name: z.string().trim().min(2).max(120).optional(),
  active: z.boolean().optional(),
  serviceIds: z.array(z.string().uuid()).optional(),
  weeklyAvailability: z.array(WeeklyAvailabilitySlotInputSchema).optional(),
});

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const organizationSlug = url.searchParams.get("organizationSlug") || undefined;
    const access = await requireStaffOrganizationAccess(request.headers, organizationSlug);
    const professionals = await listProfessionalsWithDetails(access.organization.organizationId);
    return NextResponse.json({ professionals }, { status: 200 });
  } catch (error) {
    return handleStaffRouteError(error, "GET /api/staff/professionals");
  }
}

export async function POST(request: Request) {
  try {
    const raw = await parseJsonBody(request);
    const body = CreateProfessionalBodySchema.parse(raw);
    const access = await requireStaffOrganizationAccess(request.headers, body.organizationSlug);
    const professional = await createProfessional({
      organizationId: access.organization.organizationId,
      name: body.name,
      active: body.active,
      serviceIds: body.serviceIds,
    });
    return NextResponse.json({ professional }, { status: 201 });
  } catch (error) {
    return handleStaffRouteError(error, "POST /api/staff/professionals");
  }
}

export async function PATCH(request: Request) {
  try {
    const raw = await parseJsonBody(request);
    const body = PatchProfessionalBodySchema.parse(raw);
    const access = await requireStaffOrganizationAccess(request.headers, body.organizationSlug);
    const organizationId = access.organization.organizationId;

    if (body.name !== undefined || body.active !== undefined) {
      await updateProfessional({
        organizationId,
        professionalId: body.professionalId,
        name: body.name,
        active: body.active,
      });
    }
    if (body.serviceIds !== undefined) {
      await setProfessionalServices({
        organizationId,
        professionalId: body.professionalId,
        serviceIds: body.serviceIds,
      });
    }
    if (body.weeklyAvailability !== undefined) {
      await replaceWeeklyAvailability({
        organizationId,
        professionalId: body.professionalId,
        slots: body.weeklyAvailability,
      });
    }

    const professionals = await listProfessionalsWithDetails(organizationId);
    const updated = professionals.find((p) => p.id === body.professionalId) ?? null;
    return NextResponse.json({ professional: updated }, { status: 200 });
  } catch (error) {
    return handleStaffRouteError(error, "PATCH /api/staff/professionals");
  }
}
