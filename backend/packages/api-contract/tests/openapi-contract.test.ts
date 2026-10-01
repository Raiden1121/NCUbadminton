import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { openApiDocument } from "../src/openapi.js";
import * as platformContract from "../src/platform.js";

describe("OpenAPI contract", () => {
  it("describes member and admin resource paths", () => {
    expect(openApiDocument.paths["/api/v1/admin/court-sessions"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/wallets/{userId}/topup"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/wallets/topup"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/wallets/{userId}"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/wallets/refund"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/premium-codes"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/premium-codes/{codeId}"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/users"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/me/avatar/upload-url"]).toBeUndefined();
    expect(openApiDocument.paths["/api/v1/me/avatar"]).toBeUndefined();
    expect(openApiDocument.paths["/api/v1/admin/accounting/summary"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/accounting/entries"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/premium-codes/batch"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/accounting/entries/{entryId}/void"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/accounting/entries/{entryId}/correct"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/court-sessions/{id}"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/competitions/{competitionId}"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/dashboard/details"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/penalties/{penaltyId}/reset"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/court-sessions/{id}/details"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/court-sessions/{id}/participants"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/court-sessions/{id}/reservations"].post.requestBody.required).toBe(true);
    expect(openApiDocument.paths["/api/v1/admin/users/{userId}/activity"]).toBeDefined();
    expect(openApiDocument.paths["/api/v1/admin/audit-logs"]).toBeDefined();
    expect(openApiDocument.paths["/internal/jobs/cleanup"]).toBeUndefined();
  });

  it("keeps response schemas aligned with the Zod-facing fields", () => {
    const schemas = openApiDocument.components.schemas;
    expect(schemas.ApiError.properties.error.properties.details).toBeDefined();
    expect(schemas.CourtSession.required).toEqual(expect.arrayContaining(["id", "startsAt", "endsAt", "capacity", "pricing", "status"]));
    expect(schemas.CourtSessionParticipants.properties.participants).toBeDefined();
    expect(schemas.SessionParticipant.properties.email).toBeUndefined();
    expect(schemas.SessionParticipant.properties.studentId).toBeUndefined();
    expect(schemas.Reservation.required).toEqual(expect.arrayContaining(["id", "courtSessionId", "status", "rank", "waitlistPosition"]));
    expect(schemas.Reservation.required).toContain("paymentPreference");
    expect(schemas.ReservationCreate.required).toEqual(["paymentPreference"]);
    expect(schemas.CreatedReservation.allOf[1].required).toContain("qrToken");
    expect(schemas.Wallet.properties.transactions).toBeDefined();
    expect(schemas.AdminUser.required).toEqual(expect.arrayContaining(["id", "role", "membershipTier", "chineseName"]));
    expect(schemas.Me.properties.role.enum).toContain("SUPER_ADMIN");
    expect(schemas.ViolationSummary.required).toEqual(expect.arrayContaining(["recentCount", "noShowCount", "lateCancelCount", "activePenaltyEndsAt"]));
    expect(schemas.ViolationSummary.properties.noShowCount).toBeDefined();
    expect(schemas.ViolationSummary.properties.lateCancelCount).toBeDefined();
    expect(schemas.PortalProfile.required).toEqual(expect.arrayContaining(["department", "grade"]));
    expect(schemas.Me.properties.avatarUrl).toBeUndefined();
    expect(schemas.PremiumCodeCreate.required).toEqual(["grant"]);
    expect(schemas.PremiumCode.properties.grant.enum).toEqual(["PREMIUM_MEMBERSHIP", "ADMIN_ROLE", "SUPER_ADMIN_ROLE"]);
    expect(schemas.PremiumCodeRecord.properties.status.enum).toEqual(["UNUSED", "REDEEMED", "REVOKED"]);
    expect(schemas.NotificationPublish.properties.individualUserIds.maxItems).toBe(100);
    expect(schemas.NotificationPublish.properties.sendEmail.default).toBe(false);
    expect(schemas.WalletBatchTopUp.properties.userIds.uniqueItems).toBe(true);
    expect(schemas.AdminDashboard.required).toEqual(expect.arrayContaining(["accounting", "recentSessions", "recentCompetitions"]));
    expect(schemas.CashSummary.properties.entries).toBeDefined();
    expect(schemas.CashLedgerEntry.properties.kind.enum).toContain("TOKEN_REFUND");
    expect(schemas.CashLedgerEntry.required).toEqual(expect.arrayContaining(["status", "voidedAt", "voidedById", "voidReason", "replacementOfId"]));
    expect(schemas.PenaltyReset.required).toEqual(["reason"]);
    expect(schemas.AdminDashboardDetails.properties.sessions).toBeDefined();
    expect(schemas.AdminSessionDetails.properties.payments).toBeDefined();
    expect(schemas.AdminUserActivity.properties.walletTransactions).toBeDefined();
    expect(schemas.AdminAuditLog.properties.before).toBeDefined();
  });

  it("does not expose the removed attachment contract", () => {
    expect("signedUploadSchema" in platformContract).toBe(false);
  });

  it("keeps the documented route inventory synchronized with the route modules", () => {
    const appSource = readFileSync(new URL("../../../src/app.ts", import.meta.url), "utf8");
    const routeDirectory = new URL("../../../src/routes/", import.meta.url);
    const routeSources = existsSync(routeDirectory)
      ? readdirSync(routeDirectory).filter((fileName) => fileName.endsWith(".ts")).map((fileName) => readFileSync(new URL(fileName, routeDirectory), "utf8"))
      : [];
    const source = [appSource, ...routeSources].join("\n");
    const routePattern = /app\.(get|post|patch|put|delete)\(\s*"([^"]+)"/g;
    const runtimeRoutes = new Set<string>();
    let match: RegExpExecArray | null;
    while ((match = routePattern.exec(source)) !== null) {
      const path = match[2]!;
      if (path.startsWith("/internal/")) continue;
      runtimeRoutes.add(`${match[1]!.toUpperCase()} ${path.replace(/:([^/]+)/g, "{$1}")}`);
    }
    const documentedRoutes = new Set<string>();
    for (const [path, operations] of Object.entries(openApiDocument.paths)) {
      for (const method of Object.keys(operations)) {
        documentedRoutes.add(`${method.toUpperCase()} ${path}`);
      }
    }

    expect(runtimeRoutes).toEqual(documentedRoutes);
  });
});
