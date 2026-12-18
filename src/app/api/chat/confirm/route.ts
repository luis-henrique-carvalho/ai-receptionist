import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { RastroTurno } from "@/db/schema";
import { resolveReferenceNow } from "@/modules/ai/provider";
import { loadChatState, serializeAppointment } from "@/modules/conversations/chat-state";
import { getConversation, recordMessage } from "@/modules/conversations/service";
import { readVisitorSessionFromRequest } from "@/modules/conversations/visitor-session";
import { getOrganizationById, OrganizationNotFoundError } from "@/modules/organizations/service";
import { SchedulingDomainError, type SchedulingErrorCode } from "@/modules/scheduling/errors";
import { getLocalPartsInTimezone } from "@/modules/scheduling/rules";
import { confirmOffer } from "@/modules/scheduling/service";
import { formatDurationMinutes, formatPriceCents } from "@/modules/services/rules";

const ConfirmChatBodySchema = z.object({
  offerId: z.string().uuid("Invalid offerId"),
  customerName: z.string().trim().min(1).max(120).optional(),
});

function formatBrDate(localDate: string): string {
  const [year, month, day] = localDate.split("-");
  return `${day}/${month}/${year}`;
}

function mapSchedulingErrorToHttp(code: SchedulingErrorCode): {
  status: number;
  message: string;
} {
  switch (code) {
    case "SLOT_OCCUPIED":
      return {
        status: 409,
        message:
          "Este horário acabou de ser ocupado por outra cliente. Por favor, escolha outra opção disponível ou peça novos horários no chat.",
      };
    case "OFFER_NOT_FOUND":
      return {
        status: 404,
        message: "Não encontrei esta opção de horário na sua conversa atual.",
      };
    case "CONVERSATION_NOT_FOUND":
      return {
        status: 404,
        message: "Conversa não encontrada para a sessão atual.",
      };
    case "OFFER_OUTDATED":
      return {
        status: 400,
        message:
          "O preço ou a duração deste serviço foi atualizado após a oferta. Peça novos horários para confirmar com os dados atualizados.",
      };
    case "OFFER_EXPIRED":
      return {
        status: 400,
        message: "Este horário já passou ou expirou. Peça novas opções disponíveis no chat.",
      };
    case "OFFER_INVALID":
    default:
      return {
        status: 400,
        message:
          "Esta opção foi invalidada após alteração nas preferências ou indisponibilidade do serviço. Escolha uma opção ativa ou faça uma nova busca.",
      };
  }
}

/**
 * Confirms an explicit time slot offer selected by the visitor using the signed visitor session cookie.
 */
export async function POST(request: Request) {
  const session = readVisitorSessionFromRequest(request);
  if (!session) {
    return NextResponse.json(
      {
        errorCode: "VISITOR_SESSION_REQUIRED",
        message: "Sessão de visitante ausente ou inválida. Envie uma mensagem para iniciar o chat.",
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

  const parsedBody = ConfirmChatBodySchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        errorCode: "VALIDATION_ERROR",
        message: "Identificador de oferta inválido.",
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
        {
          errorCode: "CONVERSATION_NOT_FOUND",
          message: "Conversa não encontrada para a sessão atual.",
        },
        { status: 404 },
      );
    }

    const referenceNow = resolveReferenceNow();
    const customerName = parsedBody.data.customerName || "Cliente do chat";

    try {
      const result = await confirmOffer(
        {
          organizationId: organization.id,
          conversationId: conversation.id,
          offerId: parsedBody.data.offerId,
          customerName,
        },
        { now: referenceNow },
      );

      const latencyMs = Math.max(0, Math.round(performance.now() - startedAtMs));
      const localStart = getLocalPartsInTimezone(
        result.appointment.startsAt,
        organization.timezone,
      );
      const formattedDate = formatBrDate(localStart.localDate);
      const formattedPrice = formatPriceCents(result.appointment.confirmedPriceCents);
      const formattedDuration = formatDurationMinutes(result.appointment.confirmedDurationMinutes);

      const confirmationMessage =
        result.outcome === "created"
          ? `Reserva confirmada! ${result.appointment.serviceName} com ${result.appointment.professionalName} em ${formattedDate} às ${localStart.localTime} (${formattedDuration}, ${formattedPrice}) para ${result.appointment.customerName}.`
          : `Esta oferta já havia sido confirmada anteriormente. Sua reserva segue garantida: ${result.appointment.serviceName} com ${result.appointment.professionalName} em ${formattedDate} às ${localStart.localTime} (${formattedDuration}, ${formattedPrice}) para ${result.appointment.customerName}.`;

      const trace: RastroTurno = {
        turnoId: randomUUID(),
        modelo: "transactional-confirmation",
        provedor: "backend",
        latenciaMs: latencyMs,
        ferramentas: [
          {
            nome: "confirmOffer",
            argumentos: { offerId: parsedBody.data.offerId },
            resumoRetorno: {
              outcome: result.outcome,
              appointmentId: result.appointment.id,
            },
          },
        ],
        efeitoReserva: result.outcome === "created" ? "gravou" : "reutilizou",
      };

      await recordMessage({
        organizationId: organization.id,
        conversationId: conversation.id,
        role: "assistant",
        content: confirmationMessage,
        offerIds: [parsedBody.data.offerId],
        trace,
      });

      const state = await loadChatState({ organization, conversationId: conversation.id });
      return NextResponse.json(
        {
          outcome: result.outcome,
          appointment: serializeAppointment(result.appointment),
          state,
        },
        { status: 200 },
      );
    } catch (error) {
      if (error instanceof SchedulingDomainError) {
        const latencyMs = Math.max(0, Math.round(performance.now() - startedAtMs));
        const mapped = mapSchedulingErrorToHttp(error.code);

        if (error.code !== "CONVERSATION_NOT_FOUND") {
          const trace: RastroTurno = {
            turnoId: randomUUID(),
            modelo: "transactional-confirmation",
            provedor: "backend",
            latenciaMs: latencyMs,
            ferramentas: [
              {
                nome: "confirmOffer",
                argumentos: { offerId: parsedBody.data.offerId },
                resumoRetorno: {
                  rejected: true,
                  errorCode: error.code,
                },
              },
            ],
            efeitoReserva: "rejeitou",
          };

          await recordMessage({
            organizationId: organization.id,
            conversationId: conversation.id,
            role: "assistant",
            content: mapped.message,
            offerIds: error.code === "OFFER_NOT_FOUND" ? null : [parsedBody.data.offerId],
            trace,
          });
        }

        const state = await loadChatState({ organization, conversationId: conversation.id });
        return NextResponse.json(
          {
            errorCode: error.code,
            message: mapped.message,
            state,
          },
          { status: mapped.status },
        );
      }

      throw error;
    }
  } catch (error) {
    if (error instanceof OrganizationNotFoundError) {
      return NextResponse.json(
        { errorCode: error.code, message: "Estabelecimento não encontrado." },
        { status: 404 },
      );
    }

    console.error("[POST /api/chat/confirm] Unexpected error:", error);
    return NextResponse.json(
      { errorCode: "INTERNAL_ERROR", message: "Erro ao confirmar a reserva." },
      { status: 500 },
    );
  }
}
