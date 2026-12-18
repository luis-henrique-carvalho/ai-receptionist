import "dotenv/config";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  createConversation,
  getConversation,
  recordMessage,
  updateConversationPreferences,
} from "@/modules/conversations/service";
import { getOrganizationBySlug } from "@/modules/organizations/service";
import { SchedulingDomainError } from "@/modules/scheduling/errors";
import { convertLocalToUtc, getLocalPartsInTimezone } from "@/modules/scheduling/rules";
import {
  confirmOffer,
  findAndCreateOffers,
  getConversationOffers,
  listAppointments,
} from "@/modules/scheduling/service";
import { listServices } from "@/modules/services/service";
import {
  cleanupTestConversations,
  ensureBaseSeed,
  SEED_IDS,
  SEED_SLUGS,
  withTemporarilyUpdatedService,
} from "../helpers/db-test-utils";

const TIMEZONE_SP = "America/Sao_Paulo";
// Future Fridays (dayOfWeek = 5) for deterministic integration runs.
const TARGET_FRIDAY = "2030-05-17";
const ADJACENT_FRIDAY = "2030-05-24";
const TEST_NOW = convertLocalToUtc(TARGET_FRIDAY, "08:00", TIMEZONE_SP);

describe("scheduling/integration & concurrency (PostgreSQL)", () => {
  const createdConversationIds: string[] = [];

  async function createTrackedConversation(organizationId: string) {
    const conversation = await createConversation({ organizationId });
    createdConversationIds.push(conversation.id);
    return conversation;
  }

  beforeAll(async () => {
    await ensureBaseSeed();
  });

  afterEach(async () => {
    await cleanupTestConversations(createdConversationIds.splice(0));
  });

  afterAll(async () => {
    await cleanupTestConversations(createdConversationIds.splice(0));
  });

  it("1) writes exactly 1 appointment and rejects the other with SLOT_OCCUPIED under concurrent partially overlapping confirmations", async () => {
    const salon = await getOrganizationBySlug(SEED_SLUGS.salaoAmbar);
    const conversationA = await createTrackedConversation(salon.id);
    const conversationB = await createTrackedConversation(salon.id);

    // Manicure em Gel (60 min) at 14:00-15:00 with Camila
    const offersA = await findAndCreateOffers(
      {
        organizationId: salon.id,
        conversationId: conversationA.id,
        serviceId: SEED_IDS.manicureEmGel,
        professionalId: SEED_IDS.camilaSouza,
        date: TARGET_FRIDAY,
        period: "afternoon",
      },
      { now: TEST_NOW },
    );

    // Manicure Tradicional (45 min) at 14:30-15:15 with Camila (partially overlapping 14:00-15:00)
    const offersB = await findAndCreateOffers(
      {
        organizationId: salon.id,
        conversationId: conversationB.id,
        serviceId: SEED_IDS.manicureTradicional,
        professionalId: SEED_IDS.camilaSouza,
        date: TARGET_FRIDAY,
        period: "afternoon",
      },
      { now: TEST_NOW },
    );

    const offer1400 = offersA.find(
      (offer) => getLocalPartsInTimezone(offer.startsAt, salon.timezone).localTime === "14:00",
    );
    const offer1430 = offersB.find(
      (offer) => getLocalPartsInTimezone(offer.startsAt, salon.timezone).localTime === "14:30",
    );

    expect(offer1400).toBeDefined();
    expect(offer1430).toBeDefined();

    const results = await Promise.allSettled([
      confirmOffer(
        {
          organizationId: salon.id,
          conversationId: conversationA.id,
          offerId: offer1400!.id,
          customerName: "Maria (Concurrent A)",
        },
        { now: TEST_NOW },
      ),
      confirmOffer(
        {
          organizationId: salon.id,
          conversationId: conversationB.id,
          offerId: offer1430!.id,
          customerName: "Ana (Concurrent B)",
        },
        { now: TEST_NOW },
      ),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(fulfilled[0]!.value.outcome).toBe("created");

    const error = rejected[0]!.reason;
    expect(error).toBeInstanceOf(SchedulingDomainError);
    expect((error as SchedulingDomainError).code).toBe("SLOT_OCCUPIED");

    const dayAppointments = await listAppointments({
      organizationId: salon.id,
      professionalId: SEED_IDS.camilaSouza,
      startDate: convertLocalToUtc(TARGET_FRIDAY, "00:00", TIMEZONE_SP),
      endDate: convertLocalToUtc(TARGET_FRIDAY, "23:59", TIMEZONE_SP),
    });

    expect(dayAppointments).toHaveLength(1);
    expect(dayAppointments[0]!.id).toBe(fulfilled[0]!.value.appointment.id);
  });

  it("2) allows adjacent appointments (endsAtA === startsAtB) for the same professional", async () => {
    const salon = await getOrganizationBySlug(SEED_SLUGS.salaoAmbar);
    const conversationA = await createTrackedConversation(salon.id);
    const conversationB = await createTrackedConversation(salon.id);

    const offersA = await findAndCreateOffers(
      {
        organizationId: salon.id,
        conversationId: conversationA.id,
        serviceId: SEED_IDS.manicureEmGel, // 60 min
        professionalId: SEED_IDS.camilaSouza,
        date: ADJACENT_FRIDAY,
        period: "afternoon",
      },
      { now: TEST_NOW },
    );

    const offersB = await findAndCreateOffers(
      {
        organizationId: salon.id,
        conversationId: conversationB.id,
        serviceId: SEED_IDS.manicureEmGel, // 60 min
        professionalId: SEED_IDS.camilaSouza,
        date: ADJACENT_FRIDAY,
        period: "afternoon",
      },
      { now: TEST_NOW },
    );

    const offer1400 = offersA.find(
      (offer) => getLocalPartsInTimezone(offer.startsAt, salon.timezone).localTime === "14:00",
    );
    const offer1500 = offersB.find(
      (offer) => getLocalPartsInTimezone(offer.startsAt, salon.timezone).localTime === "15:00",
    );

    expect(offer1400).toBeDefined();
    expect(offer1500).toBeDefined();
    expect(offer1400!.endsAt.getTime()).toBe(offer1500!.startsAt.getTime());

    const [resultA, resultB] = await Promise.all([
      confirmOffer(
        {
          organizationId: salon.id,
          conversationId: conversationA.id,
          offerId: offer1400!.id,
          customerName: "Customer 14:00",
        },
        { now: TEST_NOW },
      ),
      confirmOffer(
        {
          organizationId: salon.id,
          conversationId: conversationB.id,
          offerId: offer1500!.id,
          customerName: "Customer 15:00",
        },
        { now: TEST_NOW },
      ),
    ]);

    expect(resultA.outcome).toBe("created");
    expect(resultB.outcome).toBe("created");

    const dayAppointments = await listAppointments({
      organizationId: salon.id,
      professionalId: SEED_IDS.camilaSouza,
      startDate: convertLocalToUtc(ADJACENT_FRIDAY, "00:00", TIMEZONE_SP),
      endDate: convertLocalToUtc(ADJACENT_FRIDAY, "23:59", TIMEZONE_SP),
    });

    expect(dayAppointments).toHaveLength(2);
    expect(dayAppointments[0]!.endsAt.getTime()).toBe(dayAppointments[1]!.startsAt.getTime());
  });

  it("3) enforces idempotency when repeating confirmOffer with the same offerId (sequential and concurrent)", async () => {
    const salon = await getOrganizationBySlug(SEED_SLUGS.salaoAmbar);
    const conversation = await createTrackedConversation(salon.id);

    const offers = await findAndCreateOffers(
      {
        organizationId: salon.id,
        conversationId: conversation.id,
        serviceId: SEED_IDS.manicureTradicional,
        professionalId: SEED_IDS.camilaSouza,
        date: TARGET_FRIDAY,
        period: "morning",
      },
      { now: TEST_NOW },
    );

    const firstOffer = offers[0]!;
    expect(firstOffer).toBeDefined();

    const firstConfirmation = await confirmOffer(
      {
        organizationId: salon.id,
        conversationId: conversation.id,
        offerId: firstOffer.id,
        customerName: "Juliana",
      },
      { now: TEST_NOW },
    );
    expect(firstConfirmation.outcome).toBe("created");

    const [retry1, retry2] = await Promise.all([
      confirmOffer(
        {
          organizationId: salon.id,
          conversationId: conversation.id,
          offerId: firstOffer.id,
          customerName: "Juliana",
        },
        { now: TEST_NOW },
      ),
      confirmOffer(
        {
          organizationId: salon.id,
          conversationId: conversation.id,
          offerId: firstOffer.id,
          customerName: "Juliana",
        },
        { now: TEST_NOW },
      ),
    ]);

    expect(retry1.outcome).toBe("reused");
    expect(retry2.outcome).toBe("reused");
    expect(retry1.appointment.id).toBe(firstConfirmation.appointment.id);
    expect(retry2.appointment.id).toBe(firstConfirmation.appointment.id);

    const morningAppointments = await listAppointments({
      organizationId: salon.id,
      professionalId: SEED_IDS.camilaSouza,
      startDate: convertLocalToUtc(TARGET_FRIDAY, "00:00", TIMEZONE_SP),
      endDate: convertLocalToUtc(TARGET_FRIDAY, "23:59", TIMEZONE_SP),
    });
    expect(morningAppointments).toHaveLength(1);
  });

  it("4) enforces multi-tenant and conversation isolation with OFFER_NOT_FOUND and zero unauthorized writes", async () => {
    const salon = await getOrganizationBySlug(SEED_SLUGS.salaoAmbar);
    const barbershop = await getOrganizationBySlug(SEED_SLUGS.barbeariaNorte);

    const salonConvA = await createTrackedConversation(salon.id);
    const salonConvB = await createTrackedConversation(salon.id);
    const barbershopConv = await createTrackedConversation(barbershop.id);

    const salonOffers = await findAndCreateOffers(
      {
        organizationId: salon.id,
        conversationId: salonConvA.id,
        serviceId: SEED_IDS.manicureTradicional,
        date: TARGET_FRIDAY,
        period: "afternoon",
      },
      { now: TEST_NOW },
    );
    const targetOffer = salonOffers[0]!;
    expect(targetOffer).toBeDefined();

    // Cross-tenant conversation read must return null
    expect(await getConversation(barbershop.id, salonConvA.id)).toBeNull();

    // Another organization using its own conversation trying to confirm a salon offer
    await expect(
      confirmOffer(
        {
          organizationId: barbershop.id,
          conversationId: barbershopConv.id,
          offerId: targetOffer.id,
        },
        { now: TEST_NOW },
      ),
    ).rejects.toMatchObject({ code: "OFFER_NOT_FOUND" });

    // Another conversation in the same organization trying to confirm salonConvA's offer
    await expect(
      confirmOffer(
        {
          organizationId: salon.id,
          conversationId: salonConvB.id,
          offerId: targetOffer.id,
        },
        { now: TEST_NOW },
      ),
    ).rejects.toMatchObject({ code: "OFFER_NOT_FOUND" });

    // Catalog stays isolated per tenant
    const barbershopServices = await listServices({ organizationId: barbershop.id });
    expect(barbershopServices.map((service) => service.name)).toEqual(["Corte Masculino"]);

    const [salonAppointments, barbershopAppointments] = await Promise.all([
      listAppointments({
        organizationId: salon.id,
        startDate: convertLocalToUtc(TARGET_FRIDAY, "00:00", TIMEZONE_SP),
        endDate: convertLocalToUtc(TARGET_FRIDAY, "23:59", TIMEZONE_SP),
      }),
      listAppointments({
        organizationId: barbershop.id,
        startDate: convertLocalToUtc(TARGET_FRIDAY, "00:00", TIMEZONE_SP),
        endDate: convertLocalToUtc(TARGET_FRIDAY, "23:59", TIMEZONE_SP),
      }),
    ]);

    expect(salonAppointments).toHaveLength(0);
    expect(barbershopAppointments).toHaveLength(0);
  });

  it("5) invalidates offers on preference changes and rejects confirmation when service price/duration changes", async () => {
    const salon = await getOrganizationBySlug(SEED_SLUGS.salaoAmbar);
    const conversation = await createTrackedConversation(salon.id);

    await recordMessage({
      organizationId: salon.id,
      conversationId: conversation.id,
      role: "customer",
      content: "I would like gel manicure on Friday afternoon",
    });

    await updateConversationPreferences({
      organizationId: salon.id,
      conversationId: conversation.id,
      preferences: {
        serviceId: SEED_IDS.manicureEmGel,
        date: TARGET_FRIDAY,
        period: "afternoon",
      },
    });

    const offersV2 = await findAndCreateOffers(
      {
        organizationId: salon.id,
        conversationId: conversation.id,
        professionalId: SEED_IDS.camilaSouza,
      },
      { now: TEST_NOW },
    );
    expect(offersV2.length).toBeGreaterThan(0);
    expect(offersV2[0]!.conversationVersion).toBe(2);

    // Customer lowers budget to R$ 65.00 (Gel is R$ 80.00) -> R$ 80.00 offers must be invalidated
    const prefUpdate = await updateConversationPreferences({
      organizationId: salon.id,
      conversationId: conversation.id,
      preferences: {
        maxBudgetCents: 6500,
        serviceId: SEED_IDS.manicureTradicional,
      },
    });

    expect(prefUpdate.versionIncremented).toBe(true);
    expect(prefUpdate.conversation.version).toBe(3);
    expect(prefUpdate.invalidatedOfferIds.length).toBe(offersV2.length);

    const offersAfterUpdate = await getConversationOffers(salon.id, conversation.id);
    expect(offersAfterUpdate.every((offer) => offer.status === "invalidated")).toBe(true);

    await expect(
      confirmOffer(
        {
          organizationId: salon.id,
          conversationId: conversation.id,
          offerId: offersV2[0]!.id,
        },
        { now: TEST_NOW },
      ),
    ).rejects.toMatchObject({ code: "OFFER_INVALID" });

    // Generate fresh offers under conversation version 3 (Manicure Tradicional = R$ 60.00, 45 min)
    const offersV3 = await findAndCreateOffers(
      {
        organizationId: salon.id,
        conversationId: conversation.id,
        professionalId: SEED_IDS.camilaSouza,
      },
      { now: TEST_NOW },
    );
    const targetOffer = offersV3[0]!;
    expect(targetOffer).toBeDefined();
    expect(targetOffer.conversationVersion).toBe(3);

    // Temporarily change service price in DB between offer presentation and confirmation
    await withTemporarilyUpdatedService(
      salon.id,
      SEED_IDS.manicureTradicional,
      { priceCents: 6500 },
      async () => {
        await expect(
          confirmOffer(
            {
              organizationId: salon.id,
              conversationId: conversation.id,
              offerId: targetOffer.id,
            },
            { now: TEST_NOW },
          ),
        ).rejects.toMatchObject({ code: "OFFER_OUTDATED" });
      },
    );

    const finalOffers = await getConversationOffers(salon.id, conversation.id);
    const updatedOffer = finalOffers.find((offer) => offer.id === targetOffer.id);
    expect(updatedOffer?.status).toBe("invalidated");
    expect(updatedOffer?.invalidationReason).toBe("service_outdated");

    const salonAppointments = await listAppointments({
      organizationId: salon.id,
      startDate: convertLocalToUtc(TARGET_FRIDAY, "00:00", TIMEZONE_SP),
      endDate: convertLocalToUtc(TARGET_FRIDAY, "23:59", TIMEZONE_SP),
    });
    expect(salonAppointments).toHaveLength(0);
  });

  it("6) marks expired offers as expired (OFFER_EXPIRED) and rejects duration changes (OFFER_OUTDATED)", async () => {
    const salon = await getOrganizationBySlug(SEED_SLUGS.salaoAmbar);
    const conversation = await createTrackedConversation(salon.id);

    const offers = await findAndCreateOffers(
      {
        organizationId: salon.id,
        conversationId: conversation.id,
        serviceId: SEED_IDS.manicureTradicional,
        professionalId: SEED_IDS.camilaSouza,
        date: TARGET_FRIDAY,
        period: "morning",
      },
      { now: TEST_NOW },
    );
    const firstOffer = offers[0]!;
    const secondOffer = offers[1]!;
    expect(firstOffer).toBeDefined();
    expect(secondOffer).toBeDefined();

    // Confirming at or after startsAt must mark offer as expired
    await expect(
      confirmOffer(
        {
          organizationId: salon.id,
          conversationId: conversation.id,
          offerId: firstOffer.id,
        },
        { now: firstOffer.startsAt },
      ),
    ).rejects.toMatchObject({ code: "OFFER_EXPIRED" });

    // Updating durationMinutes on the service must reject with OFFER_OUTDATED
    await withTemporarilyUpdatedService(
      salon.id,
      SEED_IDS.manicureTradicional,
      { durationMinutes: 60 },
      async () => {
        await expect(
          confirmOffer(
            {
              organizationId: salon.id,
              conversationId: conversation.id,
              offerId: secondOffer.id,
            },
            { now: TEST_NOW },
          ),
        ).rejects.toMatchObject({ code: "OFFER_OUTDATED" });
      },
    );

    const offersAfter = await getConversationOffers(salon.id, conversation.id);
    expect(offersAfter.find((o) => o.id === firstOffer.id)?.status).toBe("expired");
    expect(offersAfter.find((o) => o.id === secondOffer.id)?.status).toBe("invalidated");
  });
});
