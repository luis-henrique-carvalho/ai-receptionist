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
import { cancelAppointment } from "@/modules/scheduling/service";

const CancelChatBodySchema = z.object({
  appointmentId: z.string().uuid("Identificador de reserva inválido."),
  reason: z.string().trim().max(500).optional(),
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

  const parsedBody = CancelChatBodySchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        errorCode: "VALIDATION_ERROR",
        message: "Identificador de reserva inválido.",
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

    const cancelled = await cancelAppointment(
      {
        organizationId: organization.id,
        appointmentId: parsedBody.data.appointmentId,
        actor: "cliente",
        reason: parsedBody.data.reason,
        conversationId: conversation.id,
      },
      { now: resolveReferenceNow() },
    );

    const trace: RastroTurno = {
      turnoId: randomUUID(),
      modelo: "transactional-cancellation",
      provedor: "backend",
      latenciaMs: Math.max(0, Math.round(performance.now() - startedAtMs)),
      ferramentas: [
        {
          nome: "cancelAppointment",
          argumentos: { appointmentId: parsedBody.data.appointmentId },
          resumoRetorno: { status: cancelled.status },
        },
      ],
      efeitoReserva: "gravou",
    };

    await recordMessage({
      organizationId: organization.id,
      conversationId: conversation.id,
      role: "assistant",
      content: `Reserva cancelada com sucesso: ${cancelled.serviceName} com ${cancelled.professionalName}. O horário foi liberado na agenda.`,
      trace,
    });

    const state = await loadChatState({ organization, conversationId: conversation.id });
    return NextResponse.json(
      {
        appointment: serializeAppointment(cancelled),
        state,
      },
      { status: 200 },
    );
  } catch (error) {
    if (error instanceof SchedulingDomainError) {
      const status =
        error.code === "APPOINTMENT_NOT_FOUND"
          ? 404
          : error.code === "CANCELLATION_WINDOW_CLOSED"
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

    console.error("[POST /api/chat/cancel] Unexpected error:", error);
    return NextResponse.json(
      { errorCode: "INTERNAL_ERROR", message: "Erro ao cancelar a reserva." },
      { status: 500 },
    );
  }
}
