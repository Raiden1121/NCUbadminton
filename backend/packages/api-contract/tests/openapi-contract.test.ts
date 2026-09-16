import { describe, expect, it } from "vitest";
import { openApiDocument } from "../src/openapi.js";

describe("OpenAPI contract", () => {
  it("describes member and admin resource paths", () => {
    expect(openApiDocument.paths["/api/v1/admin/court-sessions"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/wallets/{userId}/topup"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/users"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/me/avatar/upload-url"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/accounting/summary"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/accounting/entries"]).toBeDefined();
  });

  it("keeps response schemas aligned with the Zod-facing fields", () => {
    const schemas = openApiDocument.components.schemas;
    expect(schemas.ApiError.properties.error.properties.details).toBeDefined();
    expect(schemas.CourtSession.required).toEqual(expect.arrayContaining(["id", "startsAt", "endsAt", "capacity", "pricing", "status"]));
    expect(schemas.Reservation.required).toEqual(expect.arrayContaining(["id", "courtSessionId", "status", "rank", "waitlistPosition"]));
    expect(schemas.CreatedReservation.allOf[1].required).toContain("qrToken");
    expect(schemas.Wallet.properties.transactions).toBeDefined();
    expect(schemas.AdminUser.required).toEqual(expect.arrayContaining(["id", "role", "membershipTier", "chineseName"]));
    expect(schemas.Me.properties.role.enum).toContain("SUPER_ADMIN");
    expect(schemas.PremiumCodeCreate.required).toEqual(["grant"]);
    expect(schemas.PremiumCode.properties.grant.enum).toEqual(["PREMIUM_MEMBERSHIP", "ADMIN_ROLE", "SUPER_ADMIN_ROLE"]);
    expect(schemas.AdminDashboard.required).toEqual(expect.arrayContaining(["accounting", "recentSessions", "recentCompetitions"]));
    expect(schemas.CashSummary.properties.entries).toBeDefined();
  });
});
