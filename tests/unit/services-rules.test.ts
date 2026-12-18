import { describe, expect, it } from "vitest";
import {
  filterServices,
  formatDurationMinutes,
  formatPriceCents,
  normalizeSearchText,
} from "@/modules/services/rules";
import type { ServiceDTO } from "@/modules/services/schemas";

const ORGANIZATION_ID = "11111111-1111-4111-8111-111111111111";

const SERVICES_FIXTURE: ServiceDTO[] = [
  {
    id: "22222222-2222-4222-8222-222222222201",
    organizationId: ORGANIZATION_ID,
    name: "Manicure Tradicional",
    description: "Cutilagem e esmaltação tradicional.",
    priceCents: 6000,
    durationMinutes: 45,
    active: true,
  },
  {
    id: "22222222-2222-4222-8222-222222222202",
    organizationId: ORGANIZATION_ID,
    name: "Manicure em Gel",
    description: "Cutilagem e esmaltação em gel com maior durabilidade.",
    priceCents: 8000,
    durationMinutes: 60,
    active: true,
  },
  {
    id: "22222222-2222-4222-8222-222222222203",
    organizationId: ORGANIZATION_ID,
    name: "Spa dos Pés",
    description: "Esfoliação, hidratação e pedicure completa.",
    priceCents: 9500,
    durationMinutes: 60,
    active: true,
  },
  {
    id: "22222222-2222-4222-8222-222222222204",
    organizationId: ORGANIZATION_ID,
    name: "Manicure Promocional Antiga",
    description: "Pacote descontinuado.",
    priceCents: 4000,
    durationMinutes: 30,
    active: false,
  },
];

describe("services/rules", () => {
  it("normalizes search text by removing accents, collapsing spaces, and lowercasing", () => {
    expect(normalizeSearchText("  Spa dos   Pés ")).toBe("spa dos pes");
    expect(normalizeSearchText("HIDRATAÇÃO e Esmaltação")).toBe("hidratacao e esmaltacao");
  });

  it("filters services by active flag and inclusive max budget in cents", () => {
    const upTo80Brl = filterServices(SERVICES_FIXTURE, {
      maxBudgetCents: 8000,
    });
    expect(upTo80Brl.map((service) => service.name)).toEqual([
      "Manicure Tradicional",
      "Manicure em Gel",
    ]);

    const upTo50Brl = filterServices(SERVICES_FIXTURE, {
      maxBudgetCents: 5000,
    });
    expect(upTo50Brl).toEqual([]);

    const includingInactive = filterServices(SERVICES_FIXTURE, {
      maxBudgetCents: 5000,
      activeOnly: false,
    });
    expect(includingInactive.map((service) => service.name)).toEqual([
      "Manicure Promocional Antiga",
    ]);
  });

  it("filters by normalized search term across service name and description", () => {
    const byAccentlessName = filterServices(SERVICES_FIXTURE, {
      searchTerm: "pes",
    });
    expect(byAccentlessName.map((service) => service.name)).toEqual(["Spa dos Pés"]);

    const byAccentlessDescription = filterServices(SERVICES_FIXTURE, {
      searchTerm: "HIDRATACAO",
    });
    expect(byAccentlessDescription.map((service) => service.name)).toEqual(["Spa dos Pés"]);

    const combined = filterServices(SERVICES_FIXTURE, {
      searchTerm: "manicure",
      maxBudgetCents: 7000,
    });
    expect(combined.map((service) => service.name)).toEqual(["Manicure Tradicional"]);
  });

  it("formats price in BRL cents and duration in minutes consistently", () => {
    expect(formatPriceCents(0)).toBe("R$ 0,00");
    expect(formatPriceCents(6000)).toBe("R$ 60,00");
    expect(formatPriceCents(9550)).toBe("R$ 95,50");

    expect(formatDurationMinutes(45)).toBe("45 min");
    expect(formatDurationMinutes(60)).toBe("1h");
    expect(formatDurationMinutes(90)).toBe("1h 30min");
  });
});
