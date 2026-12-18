export type SchedulingErrorCode =
  | "SERVICE_NOT_FOUND"
  | "PROFESSIONAL_NOT_ELIGIBLE"
  | "OFFER_NOT_FOUND"
  | "OFFER_INVALID"
  | "OFFER_EXPIRED"
  | "OFFER_OUTDATED"
  | "SLOT_OCCUPIED"
  | "CONVERSATION_NOT_FOUND"
  | "APPOINTMENT_NOT_FOUND"
  | "APPOINTMENT_ALREADY_CANCELLED"
  | "APPOINTMENT_ALREADY_PASSED"
  | "CANCELLATION_WINDOW_CLOSED"
  | "RESCHEDULE_WINDOW_CLOSED";

/**
 * Typed domain error for scheduling and transactional confirmation operations.
 */
export class SchedulingDomainError extends Error {
  readonly code: SchedulingErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: SchedulingErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "SchedulingDomainError";
    this.code = code;
    this.details = details;
  }
}
