import type { ServiceDTO } from "./schemas";

export type ServiceFilter = {
  maxBudgetCents?: number;
  searchTerm?: string;
  activeOnly?: boolean;
};

/**
 * Normalizes search text by stripping diacritics, collapsing whitespace, and lowercasing.
 */
export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Checks whether a service matches activity, maximum budget, and normalized text search criteria.
 */
export function serviceMatchesFilter(service: ServiceDTO, filter: ServiceFilter): boolean {
  const activeOnly = filter.activeOnly ?? true;
  if (activeOnly && !service.active) {
    return false;
  }

  if (filter.maxBudgetCents !== undefined && service.priceCents > filter.maxBudgetCents) {
    return false;
  }

  if (filter.searchTerm) {
    const normalizedTerm = normalizeSearchText(filter.searchTerm);
    if (normalizedTerm.length > 0) {
      const target = normalizeSearchText(`${service.name} ${service.description}`);
      if (!target.includes(normalizedTerm)) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Filters a list of services keeping only those that satisfy the given filter.
 */
export function filterServices(
  servicesList: readonly ServiceDTO[],
  filter: ServiceFilter,
): ServiceDTO[] {
  return servicesList.filter((service) => serviceMatchesFilter(service, filter));
}

/**
 * Formats an integer price in cents as a readable BRL currency string (e.g., "R$ 60,00").
 */
export function formatPriceCents(priceCents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  })
    .format(priceCents / 100)
    .replace(/\u00a0/g, " ");
}

/**
 * Formats a duration in minutes for display (e.g., "45 min", "1h", "1h 30min").
 */
export function formatDurationMinutes(durationMinutes: number): string {
  if (durationMinutes < 60) {
    return `${durationMinutes} min`;
  }

  const hours = Math.floor(durationMinutes / 60);
  const remainingMinutes = durationMinutes % 60;
  if (remainingMinutes === 0) {
    return `${hours}h`;
  }

  return `${hours}h ${remainingMinutes}min`;
}
