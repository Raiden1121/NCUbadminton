import { afterEach, describe, expect, it, vi } from "vitest";
import {
  checkInByQr,
  createAdminMembershipCode,
  recordAdminCashEntry,
  redeemMembershipCode,
} from "../src/lib/api-client.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("membership, accounting and QR API client", () => {
  it("creates a typed seven-day membership code", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const result = { id: "code-1", code: "NCU-ABC", codePrefix: "NCU-ABC", grant: "ADMIN_ROLE", expiresAt: "2026-09-23T00:00:00.000Z", recipient: null, emailStatus: "NOT_REQUESTED" as const };
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(result), { status: 201 }));

    await expect(createAdminMembershipCode({ grant: "ADMIN_ROLE" }, "http://localhost:3000")).resolves.toEqual(result);
    expect(fetcher).toHaveBeenCalledWith("http://localhost:3000/api/v1/admin/premium-codes", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ grant: "ADMIN_ROLE" }),
    }));
  });

  it("redeems an access code and records cash operations with idempotency", async () => {
    vi.stubGlobal("document", { cookie: "ncu_mis_csrf=csrf-token" });
    const membership = { tier: "PREMIUM", expiresAt: "2027-06-30T00:00:00.000Z", expectedGraduationAt: "2027-06-30T00:00:00.000Z" };
    const entry = { id: "entry-1", kind: "BALL_PURCHASE", direction: "EXPENSE", amount: 300, userId: null, userName: null, description: "買球", occurredAt: "2026-09-16T00:00:00.000Z", operatorAdminId: "admin-1", status: "ACTIVE" as const, voidedAt: null, voidedById: null, voidReason: null, replacementOfId: null };
    const fetcher = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify(membership), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(entry), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ checkInIds: ["check-1"], method: "TOKEN", tokenAmount: 50, cashAmount: 0, nextBalance: 100 }), { status: 200 }));

    await expect(redeemMembershipCode("NCU-PREMIUM", "http://localhost:3000")).resolves.toEqual(membership);
    await expect(recordAdminCashEntry({ kind: "BALL_PURCHASE", amount: 300, description: "買球" }, "cash-1", "http://localhost:3000")).resolves.toEqual(entry);
    await expect(checkInByQr({ qrToken: "opaque-qr" }, "check-1", "http://localhost:3000")).resolves.toMatchObject({ checkInIds: ["check-1"] });
    expect(fetcher).toHaveBeenNthCalledWith(2, "http://localhost:3000/api/v1/admin/accounting/entries", expect.objectContaining({
      headers: expect.objectContaining({ "Idempotency-Key": "cash-1" }),
    }));
    expect(fetcher).toHaveBeenNthCalledWith(3, "http://localhost:3000/api/v1/admin/check-ins", expect.objectContaining({
      headers: expect.objectContaining({ "Idempotency-Key": "check-1" }),
    }));
  });
});
