import { describe, expect, it } from "vitest";
import { openApiDocument } from "../src/openapi.js";

describe("OpenAPI contract", () => {
  it("describes member and admin resource paths", () => {
    expect(openApiDocument.paths["/api/v1/admin/court-sessions"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/wallets/{userId}/topup"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/users"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/me/avatar/upload-url"]).toBeDefined();
  });

  it("keeps response schemas aligned with the Zod-facing fields", () => {
    const schemas = openApiDocument.components.schemas;
    expect(schemas.ApiError.properties.error.properties.details).toBeDefined();
    expect(schemas.CourtSession.required).toEqual(expect.arrayContaining(["id", "startsAt", "endsAt", "capacity", "fee", "status"]));
    expect(schemas.Reservation.required).toEqual(expect.arrayContaining(["id", "courtSessionId", "status", "rank", "waitlistPosition"]));
    expect(schemas.CreatedReservation.allOf[1].required).toContain("qrToken");
    expect(schemas.Wallet.properties.transactions).toBeDefined();
    expect(schemas.AdminUser.required).toEqual(expect.arrayContaining(["id", "role", "membershipTier", "portalIdentifier"]));
  });
});
