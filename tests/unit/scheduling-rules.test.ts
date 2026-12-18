import { describe, expect, it } from "vitest";
import {
  calculateAvailableSlots,
  classifyPeriodInTimezone,
  convertLocalToUtc,
  doIntervalsOverlap,
  getLocalPartsInTimezone,
  validateOfferForConfirmation,
} from "@/modules/scheduling/rules";

const TIMEZONE = "America/Sao_Paulo";
const SERVICE_45_MIN = {
  id: "22222222-2222-4222-8222-222222222201",
  name: "Manicure Tradicional",
  priceCents: 6000,
  durationMinutes: 45,
};
const SERVICE_60_MIN = {
  id: "22222222-2222-4222-8222-222222222202",
  name: "Manicure em Gel",
  priceCents: 8000,
  durationMinutes: 60,
};
const CAMILA = {
  id: "33333333-3333-4333-8333-333333333301",
  name: "Camila Souza",
};

describe("scheduling/rules", () => {
  it("converts local date/time to UTC and extracts local parts in America/Sao_Paulo across UTC midnight", () => {
    const instant = convertLocalToUtc("2026-05-15", "22:30", TIMEZONE);
    expect(instant.toISOString()).toBe("2026-05-16T01:30:00.000Z");

    const parts = getLocalPartsInTimezone(instant, TIMEZONE);
    expect(parts.localDate).toBe("2026-05-15");
    expect(parts.localTime).toBe("22:30");
    expect(parts.dayOfWeek).toBe(5); // Friday
  });

  it("classifies morning, afternoon, and evening periods accurately at hour boundaries", () => {
    expect(
      classifyPeriodInTimezone(convertLocalToUtc("2026-05-15", "06:00", TIMEZONE), TIMEZONE),
    ).toBe("morning");
    expect(
      classifyPeriodInTimezone(convertLocalToUtc("2026-05-15", "11:59", TIMEZONE), TIMEZONE),
    ).toBe("morning");
    expect(
      classifyPeriodInTimezone(convertLocalToUtc("2026-05-15", "12:00", TIMEZONE), TIMEZONE),
    ).toBe("afternoon");
    expect(
      classifyPeriodInTimezone(convertLocalToUtc("2026-05-15", "17:59", TIMEZONE), TIMEZONE),
    ).toBe("afternoon");
    expect(
      classifyPeriodInTimezone(convertLocalToUtc("2026-05-15", "18:00", TIMEZONE), TIMEZONE),
    ).toBe("evening");
    expect(
      classifyPeriodInTimezone(convertLocalToUtc("2026-05-15", "21:59", TIMEZONE), TIMEZONE),
    ).toBe("evening");
    expect(
      classifyPeriodInTimezone(convertLocalToUtc("2026-05-15", "22:00", TIMEZONE), TIMEZONE),
    ).toBeNull();
  });

  it("detects partial overlap while allowing adjacent intervals (endsAtA === startsAtB)", () => {
    const t1400 = convertLocalToUtc("2026-05-15", "14:00", TIMEZONE);
    const t1430 = convertLocalToUtc("2026-05-15", "14:30", TIMEZONE);
    const t1445 = convertLocalToUtc("2026-05-15", "14:45", TIMEZONE);
    const t1530 = convertLocalToUtc("2026-05-15", "15:30", TIMEZONE);

    expect(doIntervalsOverlap(t1400, t1445, t1430, t1530)).toBe(true);
    expect(doIntervalsOverlap(t1400, t1445, t1445, t1530)).toBe(false);
  });

  it("calculates candidate slots in 30-min increments respecting now, duration, period, and appointments", () => {
    const now = convertLocalToUtc("2026-05-15", "13:00", TIMEZONE);

    const slots = calculateAvailableSlots({
      professionals: [CAMILA],
      availabilities: [
        {
          professionalId: CAMILA.id,
          dayOfWeek: 5,
          startTime: "09:00",
          endTime: "18:00",
        },
      ],
      confirmedAppointments: [
        // Blocks 14:00-15:00 -> excludes 13:30 (ends 14:15), 14:00, 14:30, but allows 15:00
        {
          professionalId: CAMILA.id,
          startsAt: convertLocalToUtc("2026-05-15", "14:00", TIMEZONE),
          endsAt: convertLocalToUtc("2026-05-15", "15:00", TIMEZONE),
        },
      ],
      service: SERVICE_45_MIN,
      timezone: TIMEZONE,
      now,
      date: "2026-05-15",
      period: "afternoon",
    });

    const localTimes = slots.map(
      (slot) => getLocalPartsInTimezone(slot.startsAt, TIMEZONE).localTime,
    );
    expect(localTimes).toEqual(["15:00", "15:30", "16:00", "16:30", "17:00"]);
  });

  it("allows an adjacent slot starting right when an existing appointment ends", () => {
    const now = convertLocalToUtc("2026-05-15", "08:00", TIMEZONE);
    const slots = calculateAvailableSlots({
      professionals: [CAMILA],
      availabilities: [
        {
          professionalId: CAMILA.id,
          dayOfWeek: 5,
          startTime: "14:00",
          endTime: "17:00",
        },
      ],
      confirmedAppointments: [
        {
          professionalId: CAMILA.id,
          startsAt: convertLocalToUtc("2026-05-15", "14:00", TIMEZONE),
          endsAt: convertLocalToUtc("2026-05-15", "15:00", TIMEZONE),
        },
      ],
      service: SERVICE_60_MIN,
      timezone: TIMEZONE,
      now,
      date: "2026-05-15",
    });

    const localTimes = slots.map(
      (slot) => getLocalPartsInTimezone(slot.startsAt, TIMEZONE).localTime,
    );
    expect(localTimes).toEqual(["15:00", "15:30", "16:00"]);
  });

  it("validates offer confirmation eligibility (valid, superseded version, expired, outdated price/duration)", () => {
    const now = convertLocalToUtc("2026-05-15", "10:00", TIMEZONE);
    const futureStart = convertLocalToUtc("2026-05-15", "14:00", TIMEZONE);
    const pastStart = convertLocalToUtc("2026-05-15", "09:30", TIMEZONE);

    const baseOffer = {
      status: "active" as const,
      startsAt: futureStart,
      conversationVersion: 2,
      presentedPriceCents: 6000,
      presentedDurationMinutes: 45,
      invalidationReason: null,
    };

    expect(
      validateOfferForConfirmation({
        offer: baseOffer,
        conversation: { version: 2 },
        service: { active: true, priceCents: 6000, durationMinutes: 45 },
        professionalEligible: true,
        now,
      }),
    ).toEqual({ valid: true });

    const superseded = validateOfferForConfirmation({
      offer: baseOffer,
      conversation: { version: 3 },
      service: { active: true, priceCents: 6000, durationMinutes: 45 },
      professionalEligible: true,
      now,
    });
    expect(superseded).toMatchObject({
      valid: false,
      code: "OFFER_INVALID",
      nextOfferStatus: "invalidated",
    });

    const expired = validateOfferForConfirmation({
      offer: { ...baseOffer, startsAt: pastStart },
      conversation: { version: 2 },
      service: { active: true, priceCents: 6000, durationMinutes: 45 },
      professionalEligible: true,
      now,
    });
    expect(expired).toMatchObject({
      valid: false,
      code: "OFFER_EXPIRED",
      nextOfferStatus: "expired",
    });

    const outdated = validateOfferForConfirmation({
      offer: baseOffer,
      conversation: { version: 2 },
      service: { active: true, priceCents: 6500, durationMinutes: 45 },
      professionalEligible: true,
      now,
    });
    expect(outdated).toMatchObject({
      valid: false,
      code: "OFFER_OUTDATED",
      nextOfferStatus: "invalidated",
      details: {
        previousPriceCents: 6000,
        currentPriceCents: 6500,
        previousDurationMinutes: 45,
        currentDurationMinutes: 45,
      },
    });
  });
});
