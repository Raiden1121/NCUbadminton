import { describe, expect, it } from "vitest";
import { reservationStatusNotification } from "../../src/modules/reservations/domain/reservation-lifecycle.js";

describe("reservation status notifications", () => {
  it("does not notify when a newly created reservation is promoted from its temporary waitlist state", () => {
    expect(reservationStatusNotification({ previousStatus: "WAITLISTED", nextStatus: "CONFIRMED", isExistingReservation: false })).toBeNull();
  });

  it("notifies an existing confirmed reservation when it becomes waitlisted", () => {
    expect(reservationStatusNotification({ previousStatus: "CONFIRMED", nextStatus: "WAITLISTED", isExistingReservation: true })).toEqual({
      title: "已成為候補",
      body: "你的羽球場預約已改為候補。",
    });
  });

  it("notifies an existing waitlisted reservation when it is promoted", () => {
    expect(reservationStatusNotification({ previousStatus: "WAITLISTED", nextStatus: "CONFIRMED", isExistingReservation: true })).toEqual({
      title: "候補已遞補",
      body: "你的羽球場預約已從候補名單遞補為已確認。",
    });
  });
});
