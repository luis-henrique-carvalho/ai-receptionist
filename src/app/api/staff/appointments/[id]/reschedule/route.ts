import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveReferenceNow } from "@/modules/ai/provider";
import { handleStaffRouteError, parseJsonBody } from "@/modules/auth/http";
import { requireStaffOrganizationAccess } from "@/modules/auth/service";
import { serializeAppointment } from "@/modules/conversations/chat-state";
import { rescheduleAppointment } from "@/modules/scheduling/service";

const RescheduleStaffBodySchema = z.object({
  organizationSlug: z.string().trim().min(1).optional(),
  targetOfferId: z.string().uuid(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const appointmentId = z.string().uuid().parse(id);
    const raw = await parseJsonBody(request);
    const body = RescheduleStaffBodySchema.parse(raw);
    const access = await requireStaffOrganizationAccess(request.headers, body.organizationSlug);

    const result = await rescheduleAppointment(
      {
        organizationId: access.organization.organizationId,
        appointmentId,
        targetOfferId: body.targetOfferId,
        actor: "equipe",
      },
      { now: resolveReferenceNow() },
    );

    return NextResponse.json(
      {
        previousAppointment: serializeAppointment(result.previousAppointment),
        newAppointment: serializeAppointment(result.newAppointment),
      },
      { status: 200 },
    );
  } catch (error) {
    return handleStaffRouteError(error, "POST /api/staff/appointments/[id]/reschedule");
  }
}
