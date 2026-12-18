import type { CustomerStage } from "./schemas";

/**
 * Normalizes a Brazilian phone number to E.164 format (+55DDNNNNNNNNN or +55DDNNNNNNNN).
 * Handles leading international 00, carrier trunk 0, and missing country code 55.
 * Returns null when the input does not represent a valid BR phone number.
 */
export function normalizeBrazilianPhone(raw: string): string | null {
  let digits = raw.replace(/\D/g, "");
  if (!digits) {
    return null;
  }

  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }

  // Strip national trunk zero (e.g. 031999998888 -> 31999998888)
  if (!digits.startsWith("55") && digits.startsWith("0") && digits.length >= 11) {
    digits = digits.slice(1);
  }

  if (!digits.startsWith("55") && (digits.length === 10 || digits.length === 11)) {
    digits = `55${digits}`;
  }

  if (!digits.startsWith("55") || (digits.length !== 12 && digits.length !== 13)) {
    return null;
  }

  const ddd = Number(digits.slice(2, 4));
  if (!Number.isInteger(ddd) || ddd < 11 || ddd > 99) {
    return null;
  }

  return `+${digits}`;
}

/**
 * Builds equivalent lookup variants for a Brazilian phone number, including
 * with/without the 9th mobile digit and with/without the +55 prefix, so manual
 * staff records and WhatsApp inbound IDs match without duplicating customers.
 */
export function buildPhoneLookupVariants(raw: string): string[] {
  const normalized = normalizeBrazilianPhone(raw);
  if (!normalized) {
    const fallbackDigits = raw.replace(/\D/g, "");
    return fallbackDigits.length >= 8 ? [raw.trim(), fallbackDigits] : [];
  }

  const digits = normalized.slice(1); // 55 + DDD + 8/9 digits
  const ddd = digits.slice(2, 4);
  const local = digits.slice(4);

  const localVariants = new Set<string>([local]);
  if (local.length === 9 && local.startsWith("9")) {
    localVariants.add(local.slice(1));
  } else if (local.length === 8 && /^[6-9]/.test(local)) {
    localVariants.add(`9${local}`);
  }

  const variants = new Set<string>();
  for (const loc of localVariants) {
    variants.add(`+55${ddd}${loc}`);
    variants.add(`55${ddd}${loc}`);
    variants.add(`${ddd}${loc}`);
  }

  return Array.from(variants);
}

/**
 * Computes the next CRM stage based on confirmed appointments count while
 * preserving explicit terminal/manual states when appropriate.
 */
export function computeNextCustomerStage(
  currentStage: CustomerStage,
  confirmedAppointmentsCount: number,
): CustomerStage {
  if (confirmedAppointmentsCount >= 2) {
    return "recorrente";
  }
  if (confirmedAppointmentsCount === 1) {
    return "agendada";
  }
  if (currentStage === "novo") {
    return "em_atendimento";
  }
  return currentStage;
}
