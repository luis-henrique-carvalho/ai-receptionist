import "server-only";

import { tool } from "ai";
import {
  requestHumanHandoff,
  updateConversationPreferences,
} from "@/modules/conversations/service";
import { searchKnowledgeBase as queryKnowledgeBase } from "@/modules/knowledge/service";
import { listProfessionals } from "@/modules/professionals/service";
import { SchedulingDomainError } from "@/modules/scheduling/errors";
import { getLocalPartsInTimezone } from "@/modules/scheduling/rules";
import { findAndCreateOffers, listCustomerAppointments } from "@/modules/scheduling/service";
import { formatDurationMinutes, formatPriceCents } from "@/modules/services/rules";
import { getServiceById, listServices } from "@/modules/services/service";
import {
  CheckAvailabilityToolSchema,
  GetServiceDetailsToolSchema,
  ListMyAppointmentsToolSchema,
  ListProfessionalsToolSchema,
  ListServicesToolSchema,
  SearchKnowledgeBaseToolSchema,
  TransferToHumanToolSchema,
  UpdatePreferencesToolSchema,
  type ToolCallTrace,
} from "./schemas";

export type ScopedToolRuntimeContext = {
  organizationId: string;
  conversationId: string;
  customerId?: string | null;
  timezone: string;
  referenceNow: Date;
  humanPauseHours?: number;
};

/**
 * Creates the 4 server-scoped Vercel AI SDK tools for the receptionist,
 * closing over organizationId and conversationId on the server.
 */
export function createReceptionistTools(context: ScopedToolRuntimeContext) {
  const { organizationId, conversationId, customerId, timezone, referenceNow, humanPauseHours } =
    context;
  const toolTraces: ToolCallTrace[] = [];
  let createdOfferIds: string[] = [];
  let handoffTriggered = false;

  const tools = {
    listServices: tool({
      description:
        "Lists active services offered by the establishment, with optional maximum budget in cents and search term.",
      inputSchema: ListServicesToolSchema,
      execute: async (rawArgs) => {
        const args = ListServicesToolSchema.parse(rawArgs);
        const services = await listServices({
          organizationId,
          maxBudgetCents: args.maxBudgetCents,
          searchTerm: args.searchTerm,
          activeOnly: true,
        });

        const mapped = services.map((service) => ({
          id: service.id,
          name: service.name,
          description: service.description,
          priceCents: service.priceCents,
          priceFormatted: formatPriceCents(service.priceCents),
          durationMinutes: service.durationMinutes,
          durationFormatted: formatDurationMinutes(service.durationMinutes),
        }));

        toolTraces.push({
          nome: "listServices",
          argumentos: args,
          resumoRetorno: {
            count: mapped.length,
            services: mapped.map((s) => ({
              id: s.id,
              name: s.name,
              priceCents: s.priceCents,
            })),
          },
        });

        return { services: mapped };
      },
    }),

    listProfessionals: tool({
      description:
        "Lists active professionals for the establishment, optionally filtered by a specific service ID.",
      inputSchema: ListProfessionalsToolSchema,
      execute: async (rawArgs) => {
        const args = ListProfessionalsToolSchema.parse(rawArgs);
        const professionals = await listProfessionals({
          organizationId,
          serviceId: args.serviceId,
          activeOnly: true,
        });

        const mapped = professionals.map((prof) => ({
          id: prof.id,
          name: prof.name,
        }));

        toolTraces.push({
          nome: "listProfessionals",
          argumentos: args,
          resumoRetorno: {
            count: mapped.length,
            professionals: mapped.map((p) => p.name),
          },
        });

        return { professionals: mapped };
      },
    }),

    updatePreferences: tool({
      description:
        "Updates customer scheduling preferences in the current conversation, increments conversation version when relevant criteria change, and invalidates incompatible active offers.",
      inputSchema: UpdatePreferencesToolSchema,
      execute: async (rawArgs) => {
        const args = UpdatePreferencesToolSchema.parse(rawArgs);
        const result = await updateConversationPreferences({
          organizationId,
          conversationId,
          preferences: {
            serviceId: args.serviceId,
            serviceName: args.serviceName,
            professionalId: args.professionalId,
            professionalName: args.professionalName,
            maxBudgetCents: args.maxBudgetCents,
            date: args.date,
            period: args.period,
          },
          mode: args.mode,
        });

        if (result.invalidatedOfferIds.length > 0) {
          const invalidatedSet = new Set(result.invalidatedOfferIds);
          createdOfferIds = createdOfferIds.filter((id) => !invalidatedSet.has(id));
        }

        toolTraces.push({
          nome: "updatePreferences",
          argumentos: args,
          resumoRetorno: {
            version: result.conversation.version,
            versionIncremented: result.versionIncremented,
            invalidatedOffersCount: result.invalidatedOfferIds.length,
            preferences: result.conversation.preferences,
          },
        });

        return {
          version: result.conversation.version,
          versionIncremented: result.versionIncremented,
          invalidatedOffersCount: result.invalidatedOfferIds.length,
          preferences: result.conversation.preferences,
        };
      },
    }),

    checkAvailability: tool({
      description:
        "Checks real schedule availability and persists time slot offers bound to the current conversation version.",
      inputSchema: CheckAvailabilityToolSchema,
      execute: async (rawArgs) => {
        const args = CheckAvailabilityToolSchema.parse(rawArgs);

        try {
          const offers = await findAndCreateOffers(
            {
              organizationId,
              conversationId,
              serviceId: args.serviceId,
              professionalId: args.professionalId,
              maxBudgetCents: args.maxBudgetCents,
              date: args.date,
              period: args.period,
              maxOffers: args.maxOffers,
            },
            { now: referenceNow },
          );

          for (const offer of offers) {
            if (!createdOfferIds.includes(offer.id)) {
              createdOfferIds.push(offer.id);
            }
          }

          const mappedOffers = offers.map((offer) => {
            const localParts = getLocalPartsInTimezone(offer.startsAt, timezone);
            return {
              id: offer.id,
              serviceId: offer.serviceId,
              serviceName: offer.serviceName,
              professionalId: offer.professionalId,
              professionalName: offer.professionalName,
              localDate: localParts.localDate,
              localTime: localParts.localTime,
              startsAt: offer.startsAt.toISOString(),
              endsAt: offer.endsAt.toISOString(),
              priceCents: offer.presentedPriceCents,
              priceFormatted: formatPriceCents(offer.presentedPriceCents),
              durationMinutes: offer.presentedDurationMinutes,
              durationFormatted: formatDurationMinutes(offer.presentedDurationMinutes),
            };
          });

          toolTraces.push({
            nome: "checkAvailability",
            argumentos: args,
            resumoRetorno: {
              ok: true,
              offersCount: mappedOffers.length,
              offerIds: mappedOffers.map((o) => o.id),
            },
          });

          return {
            ok: true,
            offers: mappedOffers,
          };
        } catch (error) {
          if (error instanceof SchedulingDomainError) {
            toolTraces.push({
              nome: "checkAvailability",
              argumentos: args,
              resumoRetorno: {
                ok: false,
                errorCode: error.code,
                message: error.message,
              },
            });

            return {
              ok: false,
              errorCode: error.code,
              message: error.message,
              offers: [],
            };
          }

          throw error;
        }
      },
    }),

    getServiceDetails: tool({
      description:
        "Fetches full details (price, duration, description, eligible professionals) for a specific service ID.",
      inputSchema: GetServiceDetailsToolSchema,
      execute: async (rawArgs) => {
        const args = GetServiceDetailsToolSchema.parse(rawArgs);
        const [service, professionals] = await Promise.all([
          getServiceById(organizationId, args.serviceId),
          listProfessionals({
            organizationId,
            serviceId: args.serviceId,
            activeOnly: true,
          }),
        ]);

        if (!service || !service.active) {
          toolTraces.push({
            nome: "getServiceDetails",
            argumentos: args,
            resumoRetorno: { found: false },
          });
          return { found: false, service: null, professionals: [] };
        }

        const result = {
          found: true,
          service: {
            id: service.id,
            name: service.name,
            description: service.description,
            priceCents: service.priceCents,
            priceFormatted: formatPriceCents(service.priceCents),
            durationMinutes: service.durationMinutes,
            durationFormatted: formatDurationMinutes(service.durationMinutes),
          },
          professionals: professionals.map((p) => ({ id: p.id, name: p.name })),
        };

        toolTraces.push({
          nome: "getServiceDetails",
          argumentos: args,
          resumoRetorno: { found: true, serviceName: service.name },
        });
        return result;
      },
    }),

    searchKnowledgeBase: tool({
      description:
        "Searches the establishment knowledge base (policies, pre/post-care instructions, payment/location FAQs) using semantic vector search.",
      inputSchema: SearchKnowledgeBaseToolSchema,
      execute: async (rawArgs) => {
        const args = SearchKnowledgeBaseToolSchema.parse(rawArgs);
        const hits = await queryKnowledgeBase({
          organizationId,
          query: args.query,
          limit: args.limit,
        });

        toolTraces.push({
          nome: "searchKnowledgeBase",
          argumentos: args,
          resumoRetorno: {
            hitsCount: hits.length,
            titles: hits.map((h) => h.title),
          },
        });

        return { hits };
      },
    }),

    listMyAppointments: tool({
      description:
        "Lists confirmed or cancelled appointments associated with the current conversation or customer.",
      inputSchema: ListMyAppointmentsToolSchema,
      execute: async (rawArgs) => {
        const args = ListMyAppointmentsToolSchema.parse(rawArgs);
        const appointments = await listCustomerAppointments({
          organizationId,
          conversationId,
          customerId: customerId ?? undefined,
          status: args.status === "all" ? undefined : args.status,
        });

        const mapped = appointments.map((appt) => {
          const local = getLocalPartsInTimezone(appt.startsAt, timezone);
          return {
            id: appt.id,
            serviceId: appt.serviceId,
            serviceName: appt.serviceName,
            professionalId: appt.professionalId,
            professionalName: appt.professionalName,
            localDate: local.localDate,
            localTime: local.localTime,
            status: appt.status,
            priceFormatted: formatPriceCents(appt.confirmedPriceCents),
          };
        });

        toolTraces.push({
          nome: "listMyAppointments",
          argumentos: args,
          resumoRetorno: { count: mapped.length },
        });

        return { appointments: mapped };
      },
    }),

    transferToHuman: tool({
      description: "Transfers the conversation to human staff and pauses automated AI replies.",
      inputSchema: TransferToHumanToolSchema,
      execute: async (rawArgs) => {
        const args = TransferToHumanToolSchema.parse(rawArgs);
        const updated = await requestHumanHandoff(
          organizationId,
          conversationId,
          args.reason,
          humanPauseHours ?? 12,
        );
        handoffTriggered = true;

        toolTraces.push({
          nome: "transferToHuman",
          argumentos: args,
          resumoRetorno: {
            statusAtendimento: updated.attendanceStatus,
            reason: args.reason,
          },
        });

        return {
          transferred: true,
          attendanceStatus: updated.attendanceStatus,
          reason: args.reason,
        };
      },
    }),
  };

  return {
    tools,
    getToolTraces: () => [...toolTraces],
    getCreatedOfferIds: () => [...createdOfferIds],
    wasHandoffTriggered: () => handoffTriggered,
  };
}

export type ReceptionistToolSet = ReturnType<typeof createReceptionistTools>["tools"];
