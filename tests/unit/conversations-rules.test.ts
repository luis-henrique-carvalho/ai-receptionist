import { describe, expect, it } from "vitest";
import {
  detectPreferenceChanges,
  isOfferCompatibleWithPreferences,
  mergePreferences,
} from "@/modules/conversations/rules";

const SERVICE_A = "22222222-2222-4222-8222-222222222201";
const SERVICE_B = "22222222-2222-4222-8222-222222222202";
const PROF_A = "33333333-3333-4333-8333-333333333301";
const PROF_B = "33333333-3333-4333-8333-333333333302";

describe("conversations/rules", () => {
  it("merges, clears, and replaces preferences properly", () => {
    const current = {
      serviceId: SERVICE_A,
      professionalId: PROF_A,
      maxBudgetCents: 8000,
      date: "2026-05-15",
      period: "afternoon" as const,
    };

    const merged = mergePreferences(current, {
      professionalId: null,
      period: "morning",
    });

    expect(merged).toEqual({
      serviceId: SERVICE_A,
      maxBudgetCents: 8000,
      date: "2026-05-15",
      period: "morning",
    });

    const replaced = mergePreferences(current, { serviceId: SERVICE_B }, "replace");
    expect(replaced).toEqual({ serviceId: SERVICE_B });
  });

  it("detects scheduling-relevant preference changes for conversation version bumping", () => {
    const current = {
      serviceId: SERVICE_A,
      maxBudgetCents: 8000,
      date: "2026-05-15",
      period: "afternoon" as const,
    };

    expect(
      detectPreferenceChanges(current, {
        ...current,
        serviceName: "Manicure Tradicional",
      }),
    ).toEqual({
      changed: false,
      changedFields: [],
      primaryReason: null,
    });

    expect(
      detectPreferenceChanges(current, {
        ...current,
        period: "evening",
        maxBudgetCents: 9000,
      }),
    ).toEqual({
      changed: true,
      changedFields: ["maxBudgetCents", "period"],
      primaryReason: "maxBudgetCents",
    });
  });

  it("evaluates offer compatibility across service, professional, budget, date, and period in timezone", () => {
    // 2026-05-15 14:30 in America/Sao_Paulo (UTC-3) == 17:30Z
    const afternoonOffer = {
      serviceId: SERVICE_A,
      professionalId: PROF_A,
      presentedPriceCents: 8000,
      startsAt: new Date("2026-05-15T17:30:00.000Z"),
    };

    expect(
      isOfferCompatibleWithPreferences(
        afternoonOffer,
        {
          serviceId: SERVICE_A,
          professionalId: PROF_A,
          maxBudgetCents: 8000,
          date: "2026-05-15",
          period: "afternoon",
        },
        "America/Sao_Paulo",
      ),
    ).toEqual({ compatible: true });

    expect(
      isOfferCompatibleWithPreferences(
        afternoonOffer,
        { serviceId: SERVICE_B },
        "America/Sao_Paulo",
      ),
    ).toEqual({ compatible: false, invalidationReason: "service_changed" });

    expect(
      isOfferCompatibleWithPreferences(
        afternoonOffer,
        { professionalId: PROF_B },
        "America/Sao_Paulo",
      ),
    ).toEqual({ compatible: false, invalidationReason: "professional_changed" });

    expect(
      isOfferCompatibleWithPreferences(
        afternoonOffer,
        { maxBudgetCents: 7000 },
        "America/Sao_Paulo",
      ),
    ).toEqual({ compatible: false, invalidationReason: "budget_exceeded" });

    expect(
      isOfferCompatibleWithPreferences(afternoonOffer, { date: "2026-05-16" }, "America/Sao_Paulo"),
    ).toEqual({ compatible: false, invalidationReason: "date_changed" });

    expect(
      isOfferCompatibleWithPreferences(afternoonOffer, { period: "morning" }, "America/Sao_Paulo"),
    ).toEqual({ compatible: false, invalidationReason: "period_changed" });

    // 2026-05-15 21:30 in America/Sao_Paulo == 2026-05-16 00:30 UTC -> still May 15 locally
    const eveningOffer = {
      serviceId: SERVICE_A,
      professionalId: PROF_A,
      presentedPriceCents: 6000,
      startsAt: new Date("2026-05-16T00:30:00.000Z"),
    };

    expect(
      isOfferCompatibleWithPreferences(
        eveningOffer,
        { date: "2026-05-15", period: "evening" },
        "America/Sao_Paulo",
      ),
    ).toEqual({ compatible: true });
  });
});
