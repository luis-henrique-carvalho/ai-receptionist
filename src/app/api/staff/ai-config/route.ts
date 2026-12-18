import { NextResponse } from "next/server";
import { z } from "zod";
import { handleStaffRouteError, parseJsonBody } from "@/modules/auth/http";
import { requireStaffOrganizationAccess } from "@/modules/auth/service";
import { getAIConfiguration, upsertAIConfiguration } from "@/modules/organizations/service";

const PutAIConfigBodySchema = z.object({
  organizationSlug: z.string().trim().min(1).optional(),
  toneOfVoice: z.string().trim().min(2).max(160).optional(),
  extraInstructions: z.string().max(4000).optional(),
  minCancelNoticeHours: z.number().int().min(0).max(720).optional(),
  minRescheduleNoticeHours: z.number().int().min(0).max(720).optional(),
  humanPauseHours: z.number().int().min(1).max(168).optional(),
  debounceSeconds: z.number().int().min(0).max(60).optional(),
  allowAiCancellation: z.boolean().optional(),
  allowAiReschedule: z.boolean().optional(),
  preferredModel: z.string().trim().max(80).nullable().optional(),
});

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const organizationSlug = url.searchParams.get("organizationSlug") || undefined;
    const access = await requireStaffOrganizationAccess(request.headers, organizationSlug);
    const config = await getAIConfiguration(access.organization.organizationId);
    return NextResponse.json({ config }, { status: 200 });
  } catch (error) {
    return handleStaffRouteError(error, "GET /api/staff/ai-config");
  }
}

export async function PUT(request: Request) {
  try {
    const raw = await parseJsonBody(request);
    const body = PutAIConfigBodySchema.parse(raw);
    const access = await requireStaffOrganizationAccess(request.headers, body.organizationSlug);
    const config = await upsertAIConfiguration({
      organizationId: access.organization.organizationId,
      toneOfVoice: body.toneOfVoice,
      extraInstructions: body.extraInstructions,
      minCancelNoticeHours: body.minCancelNoticeHours,
      minRescheduleNoticeHours: body.minRescheduleNoticeHours,
      humanPauseHours: body.humanPauseHours,
      debounceSeconds: body.debounceSeconds,
      allowAiCancellation: body.allowAiCancellation,
      allowAiReschedule: body.allowAiReschedule,
      preferredModel: body.preferredModel,
    });
    return NextResponse.json({ config }, { status: 200 });
  } catch (error) {
    return handleStaffRouteError(error, "PUT /api/staff/ai-config");
  }
}
