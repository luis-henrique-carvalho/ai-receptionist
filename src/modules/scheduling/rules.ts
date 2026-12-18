import type { SchedulingErrorCode } from "./errors";

export type LifecyclePolicyValidationResult =
  { valid: true } | { valid: false; code: SchedulingErrorCode; message: string };

/**
 * Validates whether a confirmed appointment can be cancelled given its status,
 * start time, actor ("cliente" | "equipe" | "sistema"), and minimum notice hours.
 * Staff ("equipe") and system ("sistema") can override the minimum notice window.
 */
export function validateCancellationPolicy(params: {
  status: "confirmed" | "cancelled";
  startsAt: Date;
  now: Date;
  actor: "cliente" | "equipe" | "sistema";
  minCancelNoticeHours: number;
}): LifecyclePolicyValidationResult {
  if (params.status === "cancelled") {
    return {
      valid: false,
      code: "APPOINTMENT_ALREADY_CANCELLED",
      message: "Esta reserva já foi cancelada.",
    };
  }

  if (params.startsAt.getTime() <= params.now.getTime()) {
    return {
      valid: false,
      code: "APPOINTMENT_ALREADY_PASSED",
      message: "Não é possível cancelar uma reserva que já iniciou ou passou.",
    };
  }

  if (params.actor === "cliente" && params.minCancelNoticeHours > 0) {
    const minNoticeMs = params.minCancelNoticeHours * 3600_000;
    if (params.startsAt.getTime() - params.now.getTime() < minNoticeMs) {
      return {
        valid: false,
        code: "CANCELLATION_WINDOW_CLOSED",
        message: `Cancelamentos pelo cliente exigem antecedência mínima de ${params.minCancelNoticeHours}h.`,
      };
    }
  }

  return { valid: true };
}

/**
 * Validates whether a confirmed appointment can be rescheduled given its status,
 * start time, actor, and minimum reschedule notice hours.
 */
export function validateReschedulePolicy(params: {
  status: "confirmed" | "cancelled";
  startsAt: Date;
  now: Date;
  actor: "cliente" | "equipe" | "sistema";
  minRescheduleNoticeHours: number;
}): LifecyclePolicyValidationResult {
  if (params.status === "cancelled") {
    return {
      valid: false,
      code: "APPOINTMENT_ALREADY_CANCELLED",
      message: "Não é possível remarcar uma reserva cancelada.",
    };
  }

  if (params.startsAt.getTime() <= params.now.getTime()) {
    return {
      valid: false,
      code: "APPOINTMENT_ALREADY_PASSED",
      message: "Não é possível remarcar uma reserva que já iniciou ou passou.",
    };
  }

  if (params.actor === "cliente" && params.minRescheduleNoticeHours > 0) {
    const minNoticeMs = params.minRescheduleNoticeHours * 3600_000;
    if (params.startsAt.getTime() - params.now.getTime() < minNoticeMs) {
      return {
        valid: false,
        code: "RESCHEDULE_WINDOW_CLOSED",
        message: `Reagendamentos pelo cliente exigem antecedência mínima de ${params.minRescheduleNoticeHours}h.`,
      };
    }
  }

  return { valid: true };
}

export type TimePeriod = "morning" | "afternoon" | "evening";
export type TimePeriodFilter = TimePeriod | "any";

export type LocalTimezoneParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  localDate: string;
  localTime: string;
  dayOfWeek: number;
  minutesOfDay: number;
};

export type ProfessionalForCalculation = {
  id: string;
  name: string;
};

export type AvailabilityForCalculation = {
  professionalId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
};

export type AppointmentForCalculation = {
  professionalId: string;
  startsAt: Date;
  endsAt: Date;
};

export type ServiceForCalculation = {
  id: string;
  name: string;
  priceCents: number;
  durationMinutes: number;
};

export type AvailableSlot = {
  serviceId: string;
  serviceName: string;
  professionalId: string;
  professionalName: string;
  startsAt: Date;
  endsAt: Date;
  priceCents: number;
  durationMinutes: number;
};

export type CalculateAvailableSlotsParams = {
  professionals: readonly ProfessionalForCalculation[];
  availabilities: readonly AvailabilityForCalculation[];
  confirmedAppointments: readonly AppointmentForCalculation[];
  service: ServiceForCalculation;
  timezone: string;
  now: Date;
  date?: string;
  period?: TimePeriodFilter;
  horizonDays?: number;
  incrementMinutes?: number;
  maxOffers?: number;
};

export type OfferConfirmationValidationResult =
  | { valid: true }
  | {
      valid: false;
      code: SchedulingErrorCode;
      message: string;
      nextOfferStatus?: "invalidated" | "expired";
      invalidationReason?: string;
      details?: Record<string, unknown>;
    };

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timezone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatterCache.set(timezone, formatter);
  }
  return formatter;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function parseLocalDate(localDate: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate);
  if (!match) {
    throw new Error(`Invalid local date (expected YYYY-MM-DD): ${localDate}`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function parseLocalTime(localTime: string): { hour: number; minute: number } {
  const match = /^(\d{2}):(\d{2})$/.exec(localTime);
  if (!match) {
    throw new Error(`Invalid local time (expected HH:MM): ${localTime}`);
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) {
    throw new Error(`Local time out of valid range: ${localTime}`);
  }
  return { hour, minute };
}

/**
 * Extracts local calendar date, time, and day-of-week parts for a UTC instant in the given IANA timezone.
 */
export function getLocalPartsInTimezone(instant: Date, timezone: string): LocalTimezoneParts {
  const parts = getFormatter(timezone).formatToParts(instant);
  const values: Record<string, number> = {};

  for (const part of parts) {
    if (
      part.type === "year" ||
      part.type === "month" ||
      part.type === "day" ||
      part.type === "hour" ||
      part.type === "minute" ||
      part.type === "second"
    ) {
      values[part.type] = Number(part.value);
    }
  }

  const year = values.year ?? 0;
  const month = values.month ?? 1;
  const day = values.day ?? 1;
  const hour = (values.hour ?? 0) % 24;
  const minute = values.minute ?? 0;
  const second = values.second ?? 0;

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    localDate: `${year}-${pad2(month)}-${pad2(day)}`,
    localTime: `${pad2(hour)}:${pad2(minute)}`,
    dayOfWeek: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
    minutesOfDay: hour * 60 + minute,
  };
}

/**
 * Converts a local date (YYYY-MM-DD) and local time (HH:MM) in the given timezone to a UTC Date.
 */
export function convertLocalToUtc(localDate: string, localTime: string, timezone: string): Date {
  const { year, month, day } = parseLocalDate(localDate);
  const { hour, minute } = parseLocalTime(localTime);

  const utcGuessMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const parts1 = getLocalPartsInTimezone(new Date(utcGuessMs), timezone);
  const tzAsUtc1 = Date.UTC(
    parts1.year,
    parts1.month - 1,
    parts1.day,
    parts1.hour,
    parts1.minute,
    parts1.second,
    0,
  );
  const offset1 = tzAsUtc1 - utcGuessMs;
  let candidateMs = utcGuessMs - offset1;

  // Second pass handles DST boundary transitions cleanly.
  const parts2 = getLocalPartsInTimezone(new Date(candidateMs), timezone);
  const tzAsUtc2 = Date.UTC(
    parts2.year,
    parts2.month - 1,
    parts2.day,
    parts2.hour,
    parts2.minute,
    parts2.second,
    0,
  );
  const offset2 = tzAsUtc2 - candidateMs;
  if (offset2 !== offset1) {
    candidateMs = utcGuessMs - offset2;
  }

  return new Date(candidateMs);
}

/**
 * Adds a whole number of calendar days to a YYYY-MM-DD date string.
 */
export function addDaysToLocalDate(localDate: string, days: number): string {
  const { year, month, day } = parseLocalDate(localDate);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

/**
 * Classifies minutes since midnight into morning (06-12), afternoon (12-18), or evening (18-22).
 */
export function classifyPeriodByMinutes(minutesOfDay: number): TimePeriod | null {
  if (minutesOfDay >= 360 && minutesOfDay < 720) {
    return "morning";
  }
  if (minutesOfDay >= 720 && minutesOfDay < 1080) {
    return "afternoon";
  }
  if (minutesOfDay >= 1080 && minutesOfDay < 1320) {
    return "evening";
  }
  return null;
}

/**
 * Classifies a UTC instant into a local time-of-day period in the organization's timezone.
 */
export function classifyPeriodInTimezone(instant: Date, timezone: string): TimePeriod | null {
  const parts = getLocalPartsInTimezone(instant, timezone);
  return classifyPeriodByMinutes(parts.minutesOfDay);
}

/**
 * Checks whether two half-open intervals [startsAt, endsAt) strictly overlap.
 * Adjacent intervals (endsAtA === startsAtB) do not overlap.
 */
export function doIntervalsOverlap(
  startsAtA: Date,
  endsAtA: Date,
  startsAtB: Date,
  endsAtB: Date,
): boolean {
  return startsAtA.getTime() < endsAtB.getTime() && endsAtA.getTime() > startsAtB.getTime();
}

/**
 * Calculates available candidate slots across weekly schedules, service duration, current time, period, and confirmed appointments.
 */
export function calculateAvailableSlots(params: CalculateAvailableSlotsParams): AvailableSlot[] {
  const {
    professionals,
    availabilities,
    confirmedAppointments,
    service,
    timezone,
    now,
    date,
    period = "any",
    horizonDays = 7,
    incrementMinutes = 30,
    maxOffers,
  } = params;

  const datesToCheck: string[] = [];
  if (date) {
    datesToCheck.push(date);
  } else {
    const todayLocal = getLocalPartsInTimezone(now, timezone).localDate;
    for (let offset = 0; offset < horizonDays; offset += 1) {
      datesToCheck.push(addDaysToLocalDate(todayLocal, offset));
    }
  }

  const appointmentsByProfessional = new Map<string, Array<{ startsAt: Date; endsAt: Date }>>();
  for (const appointment of confirmedAppointments) {
    const existing = appointmentsByProfessional.get(appointment.professionalId) ?? [];
    existing.push({ startsAt: appointment.startsAt, endsAt: appointment.endsAt });
    appointmentsByProfessional.set(appointment.professionalId, existing);
  }

  const durationMs = service.durationMinutes * 60_000;
  const incrementMs = incrementMinutes * 60_000;
  const nowMs = now.getTime();
  const slots: AvailableSlot[] = [];

  for (const localDate of datesToCheck) {
    const { year, month, day } = parseLocalDate(localDate);
    const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();

    for (const professional of professionals) {
      const windows = availabilities.filter(
        (window) => window.professionalId === professional.id && window.dayOfWeek === dayOfWeek,
      );
      const professionalAppointments = appointmentsByProfessional.get(professional.id) ?? [];

      for (const window of windows) {
        const windowStart = convertLocalToUtc(localDate, window.startTime, timezone);
        const windowEnd = convertLocalToUtc(localDate, window.endTime, timezone);

        for (
          let slotStartMs = windowStart.getTime();
          slotStartMs + durationMs <= windowEnd.getTime();
          slotStartMs += incrementMs
        ) {
          if (slotStartMs <= nowMs) {
            continue;
          }

          const slotStart = new Date(slotStartMs);
          if (period !== "any") {
            const slotPeriod = classifyPeriodInTimezone(slotStart, timezone);
            if (slotPeriod !== period) {
              continue;
            }
          }

          const slotEnd = new Date(slotStartMs + durationMs);
          const hasConflict = professionalAppointments.some((appointment) =>
            doIntervalsOverlap(slotStart, slotEnd, appointment.startsAt, appointment.endsAt),
          );

          if (hasConflict) {
            continue;
          }

          slots.push({
            serviceId: service.id,
            serviceName: service.name,
            professionalId: professional.id,
            professionalName: professional.name,
            startsAt: slotStart,
            endsAt: slotEnd,
            priceCents: service.priceCents,
            durationMinutes: service.durationMinutes,
          });
        }
      }
    }
  }

  slots.sort((a, b) => {
    const timeDiff = a.startsAt.getTime() - b.startsAt.getTime();
    if (timeDiff !== 0) {
      return timeDiff;
    }
    return a.professionalName.localeCompare(b.professionalName, "en");
  });

  if (maxOffers !== undefined) {
    return slots.slice(0, maxOffers);
  }

  return slots;
}

/**
 * Validates deterministic offer eligibility rules prior to persisting an appointment.
 */
export function validateOfferForConfirmation(params: {
  offer: {
    status: "active" | "invalidated" | "confirmed" | "expired";
    startsAt: Date;
    conversationVersion: number;
    presentedPriceCents: number;
    presentedDurationMinutes: number;
    invalidationReason: string | null;
  };
  conversation: {
    version: number;
  };
  service: {
    active: boolean;
    priceCents: number;
    durationMinutes: number;
  } | null;
  professionalEligible: boolean;
  now: Date;
}): OfferConfirmationValidationResult {
  const { offer, conversation, service, professionalEligible, now } = params;

  if (offer.status === "invalidated") {
    return {
      valid: false,
      code: "OFFER_INVALID",
      message: "This offer was invalidated after conversation preferences changed.",
    };
  }

  if (offer.status === "expired") {
    return {
      valid: false,
      code: "OFFER_EXPIRED",
      message: "This offer has expired. Please request new available slots.",
    };
  }

  if (offer.status !== "active") {
    return {
      valid: false,
      code: "OFFER_INVALID",
      message: "This offer is no longer available for confirmation.",
    };
  }

  if (offer.conversationVersion !== conversation.version) {
    return {
      valid: false,
      code: "OFFER_INVALID",
      message: "Conversation preferences changed since this offer was generated.",
      nextOfferStatus: "invalidated",
      invalidationReason: "conversation_version_superseded",
    };
  }

  if (offer.startsAt.getTime() <= now.getTime()) {
    return {
      valid: false,
      code: "OFFER_EXPIRED",
      message: "This offer time slot is already in the past.",
      nextOfferStatus: "expired",
      invalidationReason: "slot_expired",
    };
  }

  if (!service || !service.active) {
    return {
      valid: false,
      code: "OFFER_INVALID",
      message: "The service for this offer is no longer active.",
      nextOfferStatus: "invalidated",
      invalidationReason: "service_unavailable",
    };
  }

  if (!professionalEligible) {
    return {
      valid: false,
      code: "OFFER_INVALID",
      message: "The professional for this offer is no longer eligible for this service.",
      nextOfferStatus: "invalidated",
      invalidationReason: "professional_unavailable",
    };
  }

  if (
    service.priceCents !== offer.presentedPriceCents ||
    service.durationMinutes !== offer.presentedDurationMinutes
  ) {
    return {
      valid: false,
      code: "OFFER_OUTDATED",
      message: "Service price or duration changed since this offer was presented.",
      nextOfferStatus: "invalidated",
      invalidationReason: "service_outdated",
      details: {
        previousPriceCents: offer.presentedPriceCents,
        currentPriceCents: service.priceCents,
        previousDurationMinutes: offer.presentedDurationMinutes,
        currentDurationMinutes: service.durationMinutes,
      },
    };
  }

  return { valid: true };
}
