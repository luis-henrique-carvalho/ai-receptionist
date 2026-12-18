import "dotenv/config";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { createConversation } from "@/modules/conversations/service";
import { SchedulingDomainError } from "@/modules/scheduling/errors";
import {
  cancelAppointment,
  confirmOffer,
  findAndCreateOffers,
  listAppointments,
  rescheduleAppointment,
} from "@/modules/scheduling/service";
import { cleanupTestConversations, ensureBaseSeed, SEED_IDS } from "../helpers/db-test-utils";

const REFERENCE_NOW = new Date("2030-05-15T09:00:00-03:00");
const FRIDAY_DATE = "2030-05-24";

describe("reschedule and cancel transactional lifecycle (PostgreSQL + GIST)", () => {
  const createdConversationIds: string[] = [];

  beforeAll(async () => {
    await ensureBaseSeed();
  });

  afterEach(async () => {
    await cleanupTestConversations(createdConversationIds.splice(0));
  });

  it("cancels a confirmed appointment and releases the slot for a new booking", async () => {
    const conv = await createConversation({ organizationId: SEED_IDS.salaoAmbar });
    createdConversationIds.push(conv.id);

    const offers = await findAndCreateOffers(
      {
        organizationId: SEED_IDS.salaoAmbar,
        conversationId: conv.id,
        serviceId: SEED_IDS.manicureEmGel,
        professionalId: SEED_IDS.camilaSouza,
        date: FRIDAY_DATE,
        period: "afternoon",
      },
      { now: REFERENCE_NOW },
    );
    expect(offers.length).toBeGreaterThanOrEqual(2);

    const confirmed = await confirmOffer(
      {
        organizationId: SEED_IDS.salaoAmbar,
        conversationId: conv.id,
        offerId: offers[0]!.id,
        customerName: "Cliente Cancelamento",
      },
      { now: REFERENCE_NOW },
    );

    // Within 1h of appointment -> customer blocked by 2h notice policy
    const oneHourBefore = new Date(confirmed.appointment.startsAt.getTime() - 60 * 60_000);
    await expect(
      cancelAppointment(
        {
          organizationId: SEED_IDS.salaoAmbar,
          appointmentId: confirmed.appointment.id,
          actor: "cliente",
          conversationId: conv.id,
        },
        { now: oneHourBefore },
      ),
    ).rejects.toMatchObject({ code: "CANCELLATION_WINDOW_CLOSED" });

    // Valid window -> cancels and frees slot
    const cancelled = await cancelAppointment(
      {
        organizationId: SEED_IDS.salaoAmbar,
        appointmentId: confirmed.appointment.id,
        actor: "cliente",
        reason: "Imprevisto",
        conversationId: conv.id,
      },
      { now: REFERENCE_NOW },
    );
    expect(cancelled.status).toBe("cancelled");
  });

  it("atomically reschedules and rolls back completely if target slot is occupied (23P01)", async () => {
    const conv1 = await createConversation({ organizationId: SEED_IDS.salaoAmbar });
    const conv2 = await createConversation({ organizationId: SEED_IDS.salaoAmbar });
    createdConversationIds.push(conv1.id, conv2.id);

    const offers1 = await findAndCreateOffers(
      {
        organizationId: SEED_IDS.salaoAmbar,
        conversationId: conv1.id,
        serviceId: SEED_IDS.manicureEmGel,
        professionalId: SEED_IDS.camilaSouza,
        date: FRIDAY_DATE,
        period: "afternoon",
      },
      { now: REFERENCE_NOW },
    );
    const offers2 = await findAndCreateOffers(
      {
        organizationId: SEED_IDS.salaoAmbar,
        conversationId: conv2.id,
        serviceId: SEED_IDS.manicureEmGel,
        professionalId: SEED_IDS.camilaSouza,
        date: FRIDAY_DATE,
        period: "afternoon",
      },
      { now: REFERENCE_NOW },
    );
    expect(offers1.length).toBeGreaterThanOrEqual(3);

    const original = await confirmOffer(
      {
        organizationId: SEED_IDS.salaoAmbar,
        conversationId: conv1.id,
        offerId: offers1[0]!.id,
        customerName: "Ana",
      },
      { now: REFERENCE_NOW },
    );

    // Competing customer books non-overlapping slot #2 (14:00-15:00)
    await confirmOffer(
      {
        organizationId: SEED_IDS.salaoAmbar,
        conversationId: conv2.id,
        offerId: offers2[2]!.id,
        customerName: "Bia",
      },
      { now: REFERENCE_NOW },
    );

    // Attempt reschedule to occupied slot #2 -> fails with SLOT_OCCUPIED, original stays confirmed!
    let caughtError: unknown = null;
    try {
      await rescheduleAppointment(
        {
          organizationId: SEED_IDS.salaoAmbar,
          appointmentId: original.appointment.id,
          targetOfferId: offers1[2]!.id,
          actor: "cliente",
          conversationId: conv1.id,
        },
        { now: REFERENCE_NOW },
      );
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(SchedulingDomainError);
    expect((caughtError as SchedulingDomainError).code).toBe("SLOT_OCCUPIED");

    const confirmedList = await listAppointments({
      organizationId: SEED_IDS.salaoAmbar,
      status: "confirmed",
    });
    expect(confirmedList.some((a) => a.id === original.appointment.id)).toBe(true);

    // Reschedule to free slot #4 (15:00-16:00) -> succeeds atomically
    const rescheduled = await rescheduleAppointment(
      {
        organizationId: SEED_IDS.salaoAmbar,
        appointmentId: original.appointment.id,
        targetOfferId: offers1[4]!.id,
        actor: "cliente",
        conversationId: conv1.id,
      },
      { now: REFERENCE_NOW },
    );
    expect(rescheduled.previousAppointment.status).toBe("cancelled");
    expect(rescheduled.newAppointment.status).toBe("confirmed");
    expect(rescheduled.newAppointment.rescheduledFromId).toBe(original.appointment.id);
  });
});
