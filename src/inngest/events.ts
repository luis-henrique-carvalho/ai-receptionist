import { eventType } from "inngest";
import { z } from "zod";

export const conversationMessageReceivedEvent = eventType("conversation/message.received", {
  schema: z.object({
    estabelecimentoId: z.string().uuid(),
    conversaId: z.string().uuid(),
    mensagemId: z.string().uuid(),
    canal: z.enum(["web", "whatsapp"]),
  }),
});

export const appointmentConfirmedEvent = eventType("scheduling/appointment.confirmed", {
  schema: z.object({
    estabelecimentoId: z.string().uuid(),
    reservaId: z.string().uuid(),
    conversaId: z.string().uuid(),
  }),
});

export const knowledgeDocumentIngestedEvent = eventType("knowledge/document.ingested", {
  schema: z.object({
    estabelecimentoId: z.string().uuid(),
    documentoId: z.string().uuid(),
  }),
});

export const appEvents = [
  conversationMessageReceivedEvent,
  appointmentConfirmedEvent,
  knowledgeDocumentIngestedEvent,
];
