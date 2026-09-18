import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const reservationSource = readFileSync(new URL("../src/pages/ReservationsPage.tsx", import.meta.url), "utf8");
const paymentDialogSource = readFileSync(new URL("../src/components/ReservationPaymentDialog.tsx", import.meta.url), "utf8");
const qrDialogSource = readFileSync(new URL("../src/components/ReservationQrDialog.tsx", import.meta.url), "utf8");
const notificationsSource = readFileSync(new URL("../src/pages/NotificationsPage.tsx", import.meta.url), "utf8");
const stylesSource = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

describe("member reservation payment and QR UI", () => {
  it("offers the two deferred payment choices and a QR action", () => {
    expect(paymentDialogSource).toContain("使用 Token");
    expect(paymentDialogSource).toContain("現金付款");
    expect(reservationSource).toContain("查看報到 QR");
    expect(reservationSource).toContain("刪除紀錄");
    expect(reservationSource).toContain("已完成");
    expect(reservationSource).toContain("hideReservationRecord");
    expect(qrDialogSource).toContain("預約報到 QR Code");
    expect(notificationsSource).toContain("navigate(-1)");
    expect(notificationsSource).toContain('navigate("/")');
  });

  it("warns before cancelling a reservation within one hour of the session", () => {
    expect(reservationSource).toContain("cancelConfirmation");
    expect(reservationSource).toContain("距離場次開始不到 1 小時");
    expect(reservationSource).toContain("Late Cancel 違規");
  });

  it("does not open the QR dialog automatically after creating a reservation", () => {
    expect(reservationSource).toContain("onSuccess: async () => {");
    const reserveMutation = reservationSource.match(/const reserveMutation = \{([\s\S]*?)\n\s*const cancelMutation/);
    expect(reserveMutation?.[1] ?? "").not.toContain("setQrReservation");
  });

  it("offers a participant-list action for every open session", () => {
    expect(reservationSource).toContain("getSessionParticipants");
    expect(reservationSource).toContain("查看預約名單");
  });

  it("keeps a long session list inside its own mobile-friendly scroll region", () => {
    expect(stylesSource).toMatch(/\.session-grid \{[^}]*max-height:[^}]*overflow-y: auto;/);
    expect(stylesSource).toContain("overscroll-behavior: contain");
    expect(reservationSource).toContain("refetchInterval: 60_000");
  });
});
