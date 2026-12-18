import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import { clientes, db } from "@/infrastructure/db";
import { createConversation } from "@/modules/conversations/service";
import {
  getCustomerDossier360,
  linkCustomerToConversation,
  resolveOrUpsertCustomer,
  updateCustomerCrmFields,
} from "@/modules/customers/service";
import { confirmOffer, findAndCreateOffers } from "@/modules/scheduling/service";
import { cleanupTestConversations, ensureBaseSeed, SEED_IDS } from "../helpers/db-test-utils";

const REFERENCE_NOW = new Date("2030-05-15T09:00:00-03:00");
const FRIDAY_DATE = "2030-05-31";

describe("customers CRM 360 integration (PostgreSQL)", () => {
  const createdCustomerIds: string[] = [];
  const createdConversationIds: string[] = [];

  beforeAll(async () => {
    await ensureBaseSeed();
  });

  afterAll(async () => {
    await cleanupTestConversations(createdConversationIds.splice(0));
    if (createdCustomerIds.length > 0) {
      await db.delete(clientes).where(inArray(clientes.id, createdCustomerIds));
    }
  });

  it("deduplicates Brazilian phone variants within the same tenant and isolates across tenants", async () => {
    const first = await resolveOrUpsertCustomer({
      organizationId: SEED_IDS.salaoAmbar,
      name: "Juliana Teste",
      phone: "(31) 97777-3333",
      origin: "manual",
    });
    createdCustomerIds.push(first.id);

    // Lookup without 9th digit & with 55 prefix resolves the exact same customer
    const second = await resolveOrUpsertCustomer({
      organizationId: SEED_IDS.salaoAmbar,
      phone: "553177773333",
      origin: "whatsapp",
    });
    expect(second.id).toBe(first.id);

    // Same phone in another tenant creates a separate isolated customer
    const otherTenant = await resolveOrUpsertCustomer({
      organizationId: SEED_IDS.barbeariaNorte,
      name: "Juliana Norte",
      phone: "31977773333",
      origin: "chat_web",
    });
    createdCustomerIds.push(otherTenant.id);
    expect(otherTenant.id).not.toBe(first.id);

    // Link to conversation, confirm appointment -> CRM stage advances & dossier reflects spend
    const conv = await createConversation({ organizationId: SEED_IDS.salaoAmbar });
    createdConversationIds.push(conv.id);
    await linkCustomerToConversation(SEED_IDS.salaoAmbar, conv.id, first.id);

    const offers = await findAndCreateOffers(
      {
        organizationId: SEED_IDS.salaoAmbar,
        conversationId: conv.id,
        serviceId: SEED_IDS.manicureTradicional,
        professionalId: SEED_IDS.camilaSouza,
        date: FRIDAY_DATE,
        period: "morning",
      },
      { now: REFERENCE_NOW },
    );
    await confirmOffer(
      {
        organizationId: SEED_IDS.salaoAmbar,
        conversationId: conv.id,
        offerId: offers[0]!.id,
        customerName: "Juliana Teste",
      },
      { now: REFERENCE_NOW },
    );

    await updateCustomerCrmFields({
      organizationId: SEED_IDS.salaoAmbar,
      customerId: first.id,
      tags: ["vip"],
      notes: "Prefere esmalte claro",
    });

    const dossier = await getCustomerDossier360(SEED_IDS.salaoAmbar, first.id);
    expect(dossier.customer.stage).toBe("agendada");
    expect(dossier.customer.confirmedAppointments).toBe(1);
    expect(dossier.customer.totalSpentCents).toBeGreaterThan(0);
    expect(dossier.customer.tags).toEqual(["vip"]);
    expect(dossier.appointments.length).toBe(1);
    expect(dossier.conversations.length).toBe(1);
  });
});
