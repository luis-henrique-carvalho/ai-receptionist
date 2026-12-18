import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { RastroTurno } from "@/db/schema";
import { resolveReferenceNow } from "@/modules/ai/provider";
import { loadChatState, serializeAppointment } from "@/modules/conversations/chat-state";
import { getConversation, recordMessage } from "@/modules/conversations/service";
import { readVisitorSessionFromRequest } from "@/modules/conversations/visitor-session";
import { getOrganizationById, OrganizationNotFoundError } from "@/modules/organizations/service";
import { SchedulingDomainError } from "@/modules/scheduling/errors";
import { getLocalPartsInTimezone } from "@/modules/scheduling/rules";
import { rescheduleAppointment } from "@/modules/scheduling/service";

const RescheduleChatBodySchema = z.object({
  appointmentId: z.string().uuid("Identificador de reserva inválido."),
  targetOfferId: z.string().uuid("Identificador de oferta de destino inválido."),
});

export async function POST(request: Request) {
  const session = readVisitorSessionFromRequest(request);
  if (!session) {
    return NextResponse.json(
      {
        errorCode: "VISITOR_SESSION_REQUIRED",
        message: "Sessão de visitante ausente ou inválida.",
      },
      { status: 401 },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { errorCode: "INVALID_JSON", message: "Corpo JSON inválido." },
      { status: 400 },
    );
  }

  const parsedBody = RescheduleChatBodySchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        errorCode: "VALIDATION_ERROR",
        message: "Dados de reagendamento inválidos.",
        issues: parsedBody.error.flatten(),
      },
      { status: 400 },
    );
  }

  const startedAtMs = performance.now();

  try {
    const [organization, conversation] = await Promise.all([
      getOrganizationById(session.organizationId),
      getConversation(session.organizationId, session.conversationId),
    ]);

    if (!conversation) {
      return NextResponse.json(
        { errorCode: "CONVERSATION_NOT_FOUND", message: "Conversa não encontrada." },
        { status: 404 },
      );
    }

    const result = await rescheduleAppointment(
      {
        organizationId: organization.id,
        appointmentId: parsedBody.data.appointmentId,
        targetOfferId: parsedBody.data.targetOfferId,
        actor: "cliente",
        conversationId: conversation.id,
      },
      { now: resolveReferenceNow() },
    );

    const local = getLocalPartsInTimezone(result.newAppointment.startsAt, organization.timezone);
    const trace: RastroTurno = {
      turnoId: randomUUID(),
      modelo: "transactional-reschedule",
      provedor: "backend",
      latenciaMs: Math.max(0, Math.round(performance.now() - startedAtMs)),
      ferramentas: [
        {
          nome: "rescheduleAppointment",
          argumentos: {
            appointmentId: parsedBody.data.appointmentId,
            targetOfferId: parsedBody.data.targetOfferId,
          },
          resumoRetorno: {
            previousAppointmentId: result.previousAppointment.id,
            newAppointmentId: result.newAppointment.id,
          },
        },
      ],
      efeitoReserva: "gravou",
    };

    await recordMessage({
      organizationId: organization.id,
      conversationId: conversation.id,
      role: "assistant",
      content: `Reserva remarcada! Novo horário confirmado: ${result.newAppointment.serviceName} com ${result.newAppointment.professionalName} em ${local.localDate} às ${local.localTime}.`,
      offerIds: [parsedBody.data.targetOfferId],
      trace,
    });

    const state = await loadChatState({ organization, conversationId: conversation.id });
    return NextResponse.json(
      {
        previousAppointment: serializeAppointment(result.previousAppointment),
        newAppointment: serializeAppointment(result.newAppointment),
        state,
      },
      { status: 200 },
    );
  } catch (error) {
    if (error instanceof SchedulingDomainError) {
      const status =
        error.code === "SLOT_OCCUPIED"
          ? 409
          : error.code === "APPOINTMENT_NOT_FOUND" || error.code === "OFFER_NOT_FOUND"
            ? 404
            : error.code === "RESCHEDULE_WINDOW_CLOSED"
              ? 422
              : 400;
      return NextResponse.json({ errorCode: error.code, message: error.message }, { status });
    }
    if (error instanceof OrganizationNotFoundError) {
      return NextResponse.json(
        { errorCode: error.code, message: "Estabelecimento não encontrado." },
        { status: 404 },
      );
    }

    console.error("[POST /api/chat/reschedule] Unexpected error:", error);
    return NextResponse.json(
      { errorCode: "INTERNAL_ERROR", message: "Erro ao remarcar a reserva." },
      { status: 500 },
    );
  }
}
