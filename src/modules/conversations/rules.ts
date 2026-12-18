import { classifyPeriodInTimezone, getLocalPartsInTimezone } from "@/modules/scheduling/rules";
import type { ConversationPreferences, ConversationPreferencesPatch } from "./schemas";

const VERSION_RELEVANT_FIELDS: ReadonlyArray<keyof ConversationPreferences> = [
  "serviceId",
  "professionalId",
  "maxBudgetCents",
  "date",
  "period",
];

const ALL_PREFERENCE_FIELDS: ReadonlyArray<keyof ConversationPreferences> = [
  "serviceId",
  "serviceName",
  "professionalId",
  "professionalName",
  "maxBudgetCents",
  "date",
  "period",
];

export type OfferForPreferenceValidation = {
  serviceId: string;
  professionalId: string;
  presentedPriceCents: number;
  startsAt: Date;
};

/**
 * Merges or replaces conversation preferences, deleting keys explicitly cleared with null.
 */
export function mergePreferences(
  current: ConversationPreferences,
  patch: ConversationPreferencesPatch,
  mode: "merge" | "replace" = "merge",
): ConversationPreferences {
  const next: ConversationPreferences = mode === "replace" ? {} : { ...current };

  for (const field of ALL_PREFERENCE_FIELDS) {
    if (!(field in patch)) {
      continue;
    }

    const value = patch[field];
    if (value === null) {
      delete next[field];
    } else if (value !== undefined) {
      (next as Record<string, unknown>)[field] = value;
    }
  }

  return next;
}

/**
 * Detects whether relevant scheduling preferences changed and require incrementing conversation version.
 */
export function detectPreferenceChanges(
  current: ConversationPreferences,
  next: ConversationPreferences,
): {
  changed: boolean;
  changedFields: Array<keyof ConversationPreferences>;
  primaryReason: string | null;
} {
  const changedFields: Array<keyof ConversationPreferences> = [];

  for (const field of VERSION_RELEVANT_FIELDS) {
    if (current[field] !== next[field]) {
      changedFields.push(field);
    }
  }

  return {
    changed: changedFields.length > 0,
    changedFields,
    primaryReason: changedFields[0] ?? null,
  };
}

/**
 * Evaluates whether an active time slot offer remains compatible with updated conversation preferences.
 */
export function isOfferCompatibleWithPreferences(
  offer: OfferForPreferenceValidation,
  newPreferences: ConversationPreferences,
  timezone: string,
): { compatible: boolean; invalidationReason?: string } {
  if (newPreferences.serviceId && offer.serviceId !== newPreferences.serviceId) {
    return { compatible: false, invalidationReason: "service_changed" };
  }

  if (newPreferences.professionalId && offer.professionalId !== newPreferences.professionalId) {
    return { compatible: false, invalidationReason: "professional_changed" };
  }

  if (
    newPreferences.maxBudgetCents !== undefined &&
    offer.presentedPriceCents > newPreferences.maxBudgetCents
  ) {
    return { compatible: false, invalidationReason: "budget_exceeded" };
  }

  if (newPreferences.date) {
    const offerLocalDate = getLocalPartsInTimezone(offer.startsAt, timezone).localDate;
    if (offerLocalDate !== newPreferences.date) {
      return { compatible: false, invalidationReason: "date_changed" };
    }
  }

  if (newPreferences.period && newPreferences.period !== "any") {
    const offerPeriod = classifyPeriodInTimezone(offer.startsAt, timezone);
    if (offerPeriod !== newPreferences.period) {
      return { compatible: false, invalidationReason: "period_changed" };
    }
  }

  return { compatible: true };
}
