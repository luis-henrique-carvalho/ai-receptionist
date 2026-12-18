import { beforeEach, describe, expect, it, vi } from "vitest";

const serviceMocks = vi.hoisted(() => ({
  listServices: vi.fn(),
  listProfessionals: vi.fn(),
  updateConversationPreferences: vi.fn(),
  findAndCreateOffers: vi.fn(),
}));

vi.mock("@/modules/services/service", () => ({
  listServices: serviceMocks.listServices,
}));

vi.mock("@/modules/professionals/service", () => ({
  listProfessionals: serviceMocks.listProfessionals,
}));

vi.mock("@/modules/conversations/service", () => ({
  updateConversationPreferences: serviceMocks.updateConversationPreferences,
}));

vi.mock("@/modules/scheduling/service", () => ({
  findAndCreateOffers: serviceMocks.findAndCreateOffers,
}));

import { buildReceptionistContext, buildTurnMessages } from "@/modules/ai/context-builder";
import { interpretCustomerMessage } from "@/modules/ai/mock-provider";
import {
  CheckAvailabilityToolSchema,
  ListProfessionalsToolSchema,
  ListServicesToolSchema,
  UpdatePreferencesToolSchema,
} from "@/modules/ai/schemas";
import { createReceptionistTools } from "@/modules/ai/tools";
import type { ConversationWithMessagesDTO } from "@/modules/conversations/schemas";
import type { OrganizationDTO } from "@/modules/organizations/schemas";
import type { ProfessionalDTO } from "@/modules/professionals/schemas";
import { convertLocalToUtc } from "@/modules/scheduling/rules";
import type { ServiceDTO } from "@/modules/services/schemas";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const CONV_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ORG_ID = "99999999-9999-4999-8999-999999999999";
const OTHER_CONV_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const DEMO_ORG: OrganizationDTO = {
  id: ORG_ID,
  slug: "salao-ambar",
  name: "Salão Âmbar (Demo)",
  timezone: "America/Sao_Paulo",
};

const DEMO_SERVICES: ServiceDTO[] = [
  {
    id: "22222222-2222-4222-8222-222222222201",
    organizationId: ORG_ID,
    name: "Manicure Tradicional",
    description: "Cutilagem e esmaltação tradicional.",
    priceCents: 6000,
    durationMinutes: 45,
    active: true,
  },
  {
    id: "22222222-2222-4222-8222-222222222202",
    organizationId: ORG_ID,
    name: "Manicure em Gel",
    description: "Cutilagem e esmaltação em gel.",
    priceCents: 8000,
    durationMinutes: 60,
    active: true,
  },
  {
    id: "22222222-2222-4222-8222-222222222203",
    organizationId: ORG_ID,
    name: "Spa dos Pés",
    description: "Esfoliação e hidratação completa.",
    priceCents: 9500,
    durationMinutes: 60,
    active: true,
  },
];

const DEMO_PROFESSIONALS: ProfessionalDTO[] = [
  {
    id: "33333333-3333-4333-8333-333333333301",
    organizationId: ORG_ID,
    name: "Camila Souza",
    active: true,
  },
  {
    id: "33333333-3333-4333-8333-333333333302",
    organizationId: ORG_ID,
    name: "Beatriz Lima",
    active: true,
  },
];

describe("ai/context-builder, tools & mock-provider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("builds context with local timezone reference, catalog, preferences, and deduplicated trailing message", () => {
    const referenceNow = convertLocalToUtc("2030-05-15", "10:30", "America/Sao_Paulo");
    const conversation: ConversationWithMessagesDTO = {
      id: CONV_ID,
      organizationId: ORG_ID,
      preferences: {
        maxBudgetCents: 8000,
        period: "afternoon",
      },
      version: 2,
      createdAt: referenceNow,
      updatedAt: referenceNow,
      messages: [
        {
          id: "m1",
          conversationId: CONV_ID,
          organizationId: ORG_ID,
          role: "customer",
          content: "Quero fazer as unhas na sexta de tarde, até R$ 80",
          offerIds: null,
          trace: null,
          createdAt: referenceNow,
        },
      ],
    };

    const context = buildReceptionistContext({
      organization: DEMO_ORG,
      conversation,
      services: DEMO_SERVICES,
      professionals: DEMO_PROFESSIONALS,
      activeOffers: [],
      currentMessage: "Quero fazer as unhas na sexta de tarde, até R$ 80",
      referenceNow,
    });

    expect(context.referenceLocalDate).toBe("2030-05-15");
    expect(context.referenceLocalTime).toBe("10:30");
    expect(context.systemPrompt).toContain("Salão Âmbar (Demo)");
    expect(context.systemPrompt).toContain("America/Sao_Paulo");
    expect(context.systemPrompt).toContain("Manicure em Gel");
    expect(context.systemPrompt).toContain("Confirmar horário");
    expect(context.messages).toHaveLength(1);

    const appended = buildTurnMessages(conversation.messages, "Prefiro com a Camila");
    expect(appended).toHaveLength(2);
    expect(appended[1]).toEqual({ role: "user", content: "Prefiro com a Camila" });
  });

  it("exposes only the 4 allowed tools and never exposes organizationId or conversationId in schemas", () => {
    const referenceNow = convertLocalToUtc("2030-05-15", "10:00", "America/Sao_Paulo");
    const toolKit = createReceptionistTools({
      organizationId: ORG_ID,
      conversationId: CONV_ID,
      timezone: "America/Sao_Paulo",
      referenceNow,
    });

    expect(Object.keys(toolKit.tools).sort()).toEqual([
      "checkAvailability",
      "getServiceDetails",
      "listMyAppointments",
      "listProfessionals",
      "listServices",
      "searchKnowledgeBase",
      "transferToHuman",
      "updatePreferences",
    ]);

    expect("organizationId" in ListServicesToolSchema.shape).toBe(false);
    expect("conversationId" in ListServicesToolSchema.shape).toBe(false);
    expect("organizationId" in ListProfessionalsToolSchema.shape).toBe(false);
    expect("conversationId" in ListProfessionalsToolSchema.shape).toBe(false);
    expect("organizationId" in UpdatePreferencesToolSchema.shape).toBe(false);
    expect("conversationId" in UpdatePreferencesToolSchema.shape).toBe(false);
    expect("organizationId" in CheckAvailabilityToolSchema.shape).toBe(false);
    expect("conversationId" in CheckAvailabilityToolSchema.shape).toBe(false);
  });

  it("enforces server-closed organizationId and conversationId even if extra IDs are passed to tool execute", async () => {
    const referenceNow = convertLocalToUtc("2030-05-15", "10:00", "America/Sao_Paulo");
    serviceMocks.listServices.mockResolvedValue([DEMO_SERVICES[0]]);
    serviceMocks.listProfessionals.mockResolvedValue([DEMO_PROFESSIONALS[0]]);
    serviceMocks.updateConversationPreferences.mockResolvedValue({
      conversation: {
        id: CONV_ID,
        organizationId: ORG_ID,
        preferences: { maxBudgetCents: 8000 },
        version: 2,
        createdAt: referenceNow,
        updatedAt: referenceNow,
      },
      invalidatedOfferIds: [],
      versionIncremented: true,
    });
    serviceMocks.findAndCreateOffers.mockResolvedValue([]);

    const toolKit = createReceptionistTools({
      organizationId: ORG_ID,
      conversationId: CONV_ID,
      timezone: "America/Sao_Paulo",
      referenceNow,
    });

    const execOpts = { toolCallId: "test-call", messages: [], context: {} };

    await toolKit.tools.listServices.execute(
      {
        maxBudgetCents: 8000,
        organizationId: OTHER_ORG_ID,
      } as never,
      execOpts,
    );
    expect(serviceMocks.listServices).toHaveBeenCalledWith({
      organizationId: ORG_ID,
      maxBudgetCents: 8000,
      searchTerm: undefined,
      activeOnly: true,
    });

    await toolKit.tools.listProfessionals.execute(
      {
        organizationId: OTHER_ORG_ID,
      } as never,
      execOpts,
    );
    expect(serviceMocks.listProfessionals).toHaveBeenCalledWith({
      organizationId: ORG_ID,
      serviceId: undefined,
      activeOnly: true,
    });

    await toolKit.tools.updatePreferences.execute(
      {
        maxBudgetCents: 8000,
        organizationId: OTHER_ORG_ID,
        conversationId: OTHER_CONV_ID,
      } as never,
      execOpts,
    );
    expect(serviceMocks.updateConversationPreferences).toHaveBeenCalledWith({
      organizationId: ORG_ID,
      conversationId: CONV_ID,
      preferences: {
        serviceId: undefined,
        serviceName: undefined,
        professionalId: undefined,
        professionalName: undefined,
        maxBudgetCents: 8000,
        date: undefined,
        period: undefined,
      },
      mode: "merge",
    });

    await toolKit.tools.checkAvailability.execute(
      {
        date: "2030-05-17",
        period: "afternoon",
        organizationId: OTHER_ORG_ID,
        conversationId: OTHER_CONV_ID,
      } as never,
      execOpts,
    );
    expect(serviceMocks.findAndCreateOffers).toHaveBeenCalledWith(
      {
        organizationId: ORG_ID,
        conversationId: CONV_ID,
        serviceId: undefined,
        professionalId: undefined,
        maxBudgetCents: undefined,
        date: "2030-05-17",
        period: "afternoon",
        maxOffers: 6,
      },
      { now: referenceNow },
    );

    expect(toolKit.getToolTraces()).toHaveLength(4);
  });

  it("deterministically parses PT-BR intents for typical search, service/professional switches, budget, and textual confirmation", () => {
    // 2030-05-15 is a Wednesday
    const wednesdayNow = convertLocalToUtc("2030-05-15", "09:00", "America/Sao_Paulo");

    const typical = interpretCustomerMessage({
      message: "Quero fazer as unhas na sexta de tarde, até R$ 80",
      services: DEMO_SERVICES,
      professionals: DEMO_PROFESSIONALS,
      referenceNow: wednesdayNow,
      timezone: "America/Sao_Paulo",
    });
    expect(typical.clearService).toBe(true);
    expect(typical.date).toBe("2030-05-17");
    expect(typical.period).toBe("afternoon");
    expect(typical.maxBudgetCents).toBe(8000);
    expect(typical.confirmationAttempt).toBe(false);

    const specific = interpretCustomerMessage({
      message: "Na verdade, prefiro Manicure em Gel com a Camila",
      services: DEMO_SERVICES,
      professionals: DEMO_PROFESSIONALS,
      referenceNow: wednesdayNow,
      timezone: "America/Sao_Paulo",
    });
    expect(specific.matchedService?.name).toBe("Manicure em Gel");
    expect(specific.matchedProfessional?.name).toBe("Camila Souza");

    const lowBudget = interpretCustomerMessage({
      message: "Quero spa dos pés até R$ 30",
      services: DEMO_SERVICES,
      professionals: DEMO_PROFESSIONALS,
      referenceNow: wednesdayNow,
      timezone: "America/Sao_Paulo",
    });
    expect(lowBudget.matchedService?.name).toBe("Spa dos Pés");
    expect(lowBudget.maxBudgetCents).toBe(3000);

    const textualConfirm = interpretCustomerMessage({
      message: "Quero esse, pode confirmar",
      services: DEMO_SERVICES,
      professionals: DEMO_PROFESSIONALS,
      referenceNow: wednesdayNow,
      timezone: "America/Sao_Paulo",
    });
    expect(textualConfirm.confirmationAttempt).toBe(true);
  });
});
