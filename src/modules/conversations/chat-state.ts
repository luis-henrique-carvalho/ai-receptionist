import "server-only";

import type { OrganizationDTO } from "@/modules/organizations/schemas";
import { getOrganizationBySlug } from "@/modules/organizations/service";
import type { AppointmentDTO, TimeSlotOfferDTO } from "@/modules/scheduling/schemas";
import { getConversationOffers, listAppointments } from "@/modules/scheduling/service";
import { listServices } from "@/modules/services/service";
import type {
  ChatStateDTO,
  ConversationWithMessagesDTO,
  SerializedAppointmentDTO,
  SerializedMessageDTO,
  SerializedTimeSlotOfferDTO,
} from "./schemas";
import { getConversation } from "./service";

/**
 * Serializes an AppointmentDTO into JSON-safe ISO strings for client and API responses.
 */
export function serializeAppointment(appointment: AppointmentDTO): SerializedAppointmentDTO {
  return {
    ...appointment,
    startsAt: appointment.startsAt.toISOString(),
    endsAt: appointment.endsAt.toISOString(),
    createdAt: appointment.createdAt.toISOString(),
  };
}

/**
 * Serializes a TimeSlotOfferDTO into JSON-safe ISO strings for client and API responses.
 */
export function serializeOffer(offer: TimeSlotOfferDTO): SerializedTimeSlotOfferDTO {
  return {
    ...offer,
    startsAt: offer.startsAt.toISOString(),
    endsAt: offer.endsAt.toISOString(),
    createdAt: offer.createdAt.toISOString(),
  };
}

function serializeMessage(
  message: ConversationWithMessagesDTO["messages"][number],
): SerializedMessageDTO {
  return {
    ...message,
    createdAt: message.createdAt.toISOString(),
  };
}

/**
 * Loads the complete visitor-scoped chat state for an organization and optional conversation.
 */
export async function loadChatState(params: {
  organization: OrganizationDTO;
  conversationId?: string | null;
}): Promise<ChatStateDTO> {
  const { organization, conversationId } = params;

  const catalog = await listServices({
    organizationId: organization.id,
    activeOnly: true,
  });

  const catalogSummary = catalog.map((service) => ({
    id: service.id,
    name: service.name,
    description: service.description,
    priceCents: service.priceCents,
    durationMinutes: service.durationMinutes,
  }));

  if (!conversationId) {
    return {
      organization,
      conversation: null,
      messages: [],
      offers: [],
      appointments: [],
      catalogSummary,
    };
  }

  const conversation = await getConversation(organization.id, conversationId);
  if (!conversation) {
    return {
      organization,
      conversation: null,
      messages: [],
      offers: [],
      appointments: [],
      catalogSummary,
    };
  }

  const [offers, orgAppointments] = await Promise.all([
    getConversationOffers(organization.id, conversation.id, { activeOnly: false }),
    listAppointments({ organizationId: organization.id, status: "confirmed" }),
  ]);

  const conversationAppointments = orgAppointments.filter(
    (appointment) => appointment.conversationId === conversation.id,
  );

  return {
    organization,
    conversation: {
      id: conversation.id,
      organizationId: conversation.organizationId,
      preferences: conversation.preferences,
      version: conversation.version,
      createdAt: conversation.createdAt.toISOString(),
      updatedAt: conversation.updatedAt.toISOString(),
    },
    messages: conversation.messages.map(serializeMessage),
    offers: offers.map(serializeOffer),
    appointments: conversationAppointments.map(serializeAppointment),
    catalogSummary,
  };
}

/**
 * Loads the visitor chat state starting from an organization slug and optional verified visitor session.
 */
export async function loadChatStateBySlug(params: {
  organizationSlug: string;
  session?: { organizationId: string; conversationId: string } | null;
}): Promise<ChatStateDTO> {
  const organization = await getOrganizationBySlug(params.organizationSlug);
  const validConversationId =
    params.session && params.session.organizationId === organization.id
      ? params.session.conversationId
      : null;

  return loadChatState({
    organization,
    conversationId: validConversationId,
  });
}
