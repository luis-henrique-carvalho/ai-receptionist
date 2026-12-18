import { NextResponse } from "next/server";
import { z } from "zod";
import { handleStaffRouteError, parseJsonBody } from "@/modules/auth/http";
import { requireStaffOrganizationAccess } from "@/modules/auth/service";
import { CustomerStageSchema } from "@/modules/customers/schemas";
import { createManualCustomer, listOrganizationCustomers } from "@/modules/customers/service";

const CreateCustomerBodySchema = z.object({
  organizationSlug: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(8).max(32),
  email: z.string().trim().email().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  notes: z.string().max(4000).optional().default(""),
});

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const organizationSlug = url.searchParams.get("organizationSlug") || undefined;
    const search = url.searchParams.get("search") || undefined;
    const stageParam = url.searchParams.get("stage") || undefined;
    const stage = stageParam ? CustomerStageSchema.parse(stageParam) : undefined;

    const access = await requireStaffOrganizationAccess(request.headers, organizationSlug);
    const customers = await listOrganizationCustomers(access.organization.organizationId, {
      search,
      stage,
    });
    return NextResponse.json({ customers }, { status: 200 });
  } catch (error) {
    return handleStaffRouteError(error, "GET /api/staff/customers");
  }
}

export async function POST(request: Request) {
  try {
    const raw = await parseJsonBody(request);
    const body = CreateCustomerBodySchema.parse(raw);
    const access = await requireStaffOrganizationAccess(request.headers, body.organizationSlug);
    const customer = await createManualCustomer({
      organizationId: access.organization.organizationId,
      name: body.name,
      phone: body.phone,
      email: body.email,
      tags: body.tags,
      notes: body.notes,
    });
    return NextResponse.json({ customer }, { status: 201 });
  } catch (error) {
    return handleStaffRouteError(error, "POST /api/staff/customers");
  }
}
