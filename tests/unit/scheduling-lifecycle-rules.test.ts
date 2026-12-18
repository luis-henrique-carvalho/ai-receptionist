import { describe, expect, it } from "vitest";
import { validateCancellationPolicy, validateReschedulePolicy } from "@/modules/scheduling/rules";

describe("scheduling lifecycle rules", () => {
  const now = new Date("2030-05-15T10:00:00-03:00");

  it("enforces cancellation notice window for customers but allows staff override", () => {
    const soonStart = new Date("2030-05-15T11:00:00-03:00"); // 1h ahead (< 2h)

    const customerCheck = validateCancellationPolicy({
      status: "confirmed",
      startsAt: soonStart,
      now,
      actor: "cliente",
      minCancelNoticeHours: 2,
    });
    expect(customerCheck.valid).toBe(false);
    if (!customerCheck.valid) {
      expect(customerCheck.code).toBe("CANCELLATION_WINDOW_CLOSED");
    }

    const staffCheck = validateCancellationPolicy({
      status: "confirmed",
      startsAt: soonStart,
      now,
      actor: "equipe",
      minCancelNoticeHours: 2,
    });
    expect(staffCheck.valid).toBe(true);
  });

  it("rejects already cancelled or past appointments", () => {
    const pastStart = new Date("2030-05-15T09:00:00-03:00");
    const cancelledCheck = validateCancellationPolicy({
      status: "cancelled",
      startsAt: new Date("2030-05-16T10:00:00-03:00"),
      now,
      actor: "cliente",
      minCancelNoticeHours: 2,
    });
    expect(cancelledCheck.valid).toBe(false);
    if (!cancelledCheck.valid) {
      expect(cancelledCheck.code).toBe("APPOINTMENT_ALREADY_CANCELLED");
    }

    const pastCheck = validateReschedulePolicy({
      status: "confirmed",
      startsAt: pastStart,
      now,
      actor: "equipe",
      minRescheduleNoticeHours: 2,
    });
    expect(pastCheck.valid).toBe(false);
    if (!pastCheck.valid) {
      expect(pastCheck.code).toBe("APPOINTMENT_ALREADY_PASSED");
    }
  });
});
