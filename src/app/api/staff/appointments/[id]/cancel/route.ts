import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveReferenceNow } from "@/modules/ai/provider";
import { handleStaffRouteError, parseJsonBody } from "@/modules/auth/http";
import { requireStaffOrganizationAccess } from "@/modules/auth/service";
import { serializeAppointment } from "@/modules/conversations/chat-state";
import { cancelAppointment } from "@/modules/scheduling/service";

const CancelStaffBodySchema = z.object({
  organizationSlug: z.string().trim().min(1).optional(),
  reason: z.string().trim().max(500).optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const appointmentId = z.string().uuid().parse(id);
    const raw = (await parseJsonBody(request)) ?? {};
    const body = CancelStaffBodySchema.parse(raw);
    const access = await requireStaffOrganizationAccess(request.headers, body.organizationSlug);

    const cancelled = await cancelAppointment(
      {
        organizationId: access.organization.organizationId,
        appointmentId,
        actor: "equipe",
        reason: body.reason,
      },
      { now: resolveReferenceNow() },
    );

    return NextResponse.json({ appointment: serializeAppointment(cancelled) }, { status: 200 });
  } catch (error) {
    return handleStaffRouteError(error, "POST /api/staff/appointments/[id]/cancel");
  }
}
