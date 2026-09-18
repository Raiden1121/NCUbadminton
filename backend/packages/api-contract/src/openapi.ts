const apiErrorResponse = { $ref: "#/components/responses/ApiError" };
const sessionSecurity = [{ session: [] }];
const csrfHeader = {
  name: "X-CSRF-Token",
  in: "header",
  required: true,
  schema: { type: "string" },
};
const idempotencyHeader = {
  name: "Idempotency-Key",
  in: "header",
  required: true,
  schema: { type: "string", minLength: 1, maxLength: 200 },
};

export const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "NCU MIS Badminton API",
    version: "0.1.0",
    description: "Backend-owned authentication, membership, reservation, wallet and club operations.",
  },
  servers: [{ url: "http://localhost:3000" }],
  tags: [
    { name: "health" },
    { name: "auth" },
    { name: "membership" },
    { name: "reservations" },
    { name: "wallet" },
    { name: "notifications" },
    { name: "competitions" },
    { name: "admin" },
    { name: "internal" },
  ],
  paths: {
    "/api/v1/healthz": {
      get: { tags: ["health"], responses: { "200": { $ref: "#/components/responses/Health" } } },
    },
    "/api/v1/openapi.json": {
      get: { tags: ["health"], security: sessionSecurity, responses: { "200": { description: "OpenAPI document" }, "401": apiErrorResponse, "403": apiErrorResponse } },
    },
    "/api/v1/auth/portal": {
      get: {
        tags: ["auth"],
        parameters: [{ name: "returnPath", in: "query", required: false, schema: { type: "string", pattern: "^/" } }],
        responses: { "302": { description: "Redirects to NCU Portal" }, "500": apiErrorResponse },
      },
    },
    "/api/v1/auth/portal/callback": {
      get: {
        tags: ["auth"],
        parameters: [
          { name: "code", in: "query", required: false, schema: { type: "string" } },
          { name: "state", in: "query", required: false, schema: { type: "string" } },
          { name: "error", in: "query", required: false, schema: { type: "string" } },
          { name: "error_description", in: "query", required: false, schema: { type: "string" } },
        ],
        responses: { "302": { description: "Creates an HttpOnly session and redirects to the SPA" }, "401": apiErrorResponse, "502": apiErrorResponse },
      },
    },
    "/api/v1/auth/logout": {
      post: {
        tags: ["auth"],
        security: sessionSecurity,
        parameters: [csrfHeader],
        responses: { "204": { description: "Session revoked" }, "401": apiErrorResponse, "403": apiErrorResponse },
      },
    },
    "/api/v1/me": {
      get: {
        tags: ["auth"],
        security: sessionSecurity,
        responses: { "200": { $ref: "#/components/responses/Me" }, "401": apiErrorResponse },
      },
    },
    "/api/v1/membership": {
      get: {
        tags: ["membership"],
        security: sessionSecurity,
        responses: { "200": { $ref: "#/components/responses/Membership" }, "401": apiErrorResponse },
      },
    },
    "/api/v1/membership/premium-codes/redeem": {
      post: {
        tags: ["membership"],
        security: sessionSecurity,
        parameters: [csrfHeader],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/PremiumCodeRedeem" } } } },
        responses: { "200": { $ref: "#/components/responses/Membership" }, "400": apiErrorResponse, "401": apiErrorResponse, "403": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/admin/premium-codes": {
      get: {
        tags: ["admin"],
        security: sessionSecurity,
        responses: { "200": { description: "All membership codes visible to administrators", content: { "application/json": { schema: { type: "array", items: { $ref: "#/components/schemas/PremiumCodeRecord" } } } } }, "403": apiErrorResponse },
      },
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/PremiumCodeCreate" } } } },
        responses: { "201": { $ref: "#/components/responses/PremiumCode" }, "400": apiErrorResponse, "403": apiErrorResponse },
      },
    },
    "/api/v1/admin/premium-codes/batch": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/PremiumCodeBatch" } } } },
        responses: { "201": { description: "Raw Premium codes returned; encrypted display copies are available to administrators in the archive", content: { "application/json": { schema: { type: "array", items: { $ref: "#/components/schemas/PremiumCode" } } } } }, "400": apiErrorResponse, "403": apiErrorResponse },
      },
    },
    "/api/v1/admin/premium-codes/{codeId}/revoke": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/CodeId" }],
        responses: { "204": { description: "Unused code revoked" }, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/admin/premium-codes/{codeId}": {
      delete: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/CodeId" }],
        responses: { "204": { description: "Membership code permanently deleted" }, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/admin/accounting/summary": {
      get: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [
          { name: "from", in: "query", required: false, schema: { type: "string", format: "date-time" } },
          { name: "to", in: "query", required: false, schema: { type: "string", format: "date-time" } },
        ],
        responses: { "200": { $ref: "#/components/responses/CashSummary" }, "403": apiErrorResponse },
      },
    },
    "/api/v1/admin/accounting/entries": {
      get: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [
          { name: "from", in: "query", required: false, schema: { type: "string", format: "date-time" } },
          { name: "to", in: "query", required: false, schema: { type: "string", format: "date-time" } },
        ],
        responses: { "200": { description: "Cash ledger entries", content: { "application/json": { schema: { type: "array", items: { $ref: "#/components/schemas/CashLedgerEntry" } } } } }, "403": apiErrorResponse },
      },
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, idempotencyHeader],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CashEntry" } } } },
        responses: { "201": { description: "Cash ledger entry recorded", content: { "application/json": { schema: { $ref: "#/components/schemas/CashLedgerEntry" } } } }, "400": apiErrorResponse, "403": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/admin/accounting/entries/{entryId}/void": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/EntryId" }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CashVoid" } } } },
        responses: { "200": { description: "Cash ledger entry voided", content: { "application/json": { schema: { $ref: "#/components/schemas/CashLedgerEntry" } } } }, "400": apiErrorResponse, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/admin/accounting/entries/{entryId}/correct": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, idempotencyHeader, { $ref: "#/components/parameters/EntryId" }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CashCorrection" } } } },
        responses: { "200": { description: "Replacement cash ledger entry recorded", content: { "application/json": { schema: { $ref: "#/components/schemas/CashLedgerEntry" } } } }, "400": apiErrorResponse, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/court-sessions": {
      get: {
        tags: ["reservations"],
        security: sessionSecurity,
        parameters: [
          { name: "from", in: "query", required: false, schema: { type: "string", format: "date-time" } },
          { name: "to", in: "query", required: false, schema: { type: "string", format: "date-time" } },
        ],
        responses: { "200": { $ref: "#/components/responses/CourtSessions" }, "401": apiErrorResponse },
      },
    },
    "/api/v1/court-sessions/{id}/participants": {
      get: {
        tags: ["reservations"],
        security: sessionSecurity,
        parameters: [{ $ref: "#/components/parameters/Id" }],
        responses: { "200": { $ref: "#/components/responses/CourtSessionParticipants" }, "401": apiErrorResponse, "404": apiErrorResponse },
      },
    },
    "/api/v1/me/reservations": {
      get: {
        tags: ["reservations"],
        security: sessionSecurity,
        responses: { "200": { $ref: "#/components/responses/Reservations" }, "401": apiErrorResponse },
      },
    },
    "/api/v1/me/reservations/{reservationId}": {
      delete: {
        tags: ["reservations"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/ReservationId" }],
        responses: { "204": { description: "Reservation history hidden for the current member" }, "401": apiErrorResponse, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/court-sessions/{id}/reservations": {
      post: {
        tags: ["reservations"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/Id" }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/ReservationCreate" } } } },
        responses: { "201": { $ref: "#/components/responses/CreatedReservation" }, "400": apiErrorResponse, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/reservations/{reservationId}": {
      delete: {
        tags: ["reservations"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/ReservationId" }],
        requestBody: { required: false, content: { "application/json": { schema: { $ref: "#/components/schemas/Cancel" } } } },
        responses: { "200": { $ref: "#/components/responses/Reservation" }, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/admin/court-sessions/{id}/participation": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/Id" }],
        responses: { "204": { description: "Admin participation joined" }, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
      delete: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/Id" }],
        responses: { "204": { description: "Admin participation cancelled" }, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/admin/court-sessions": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/SessionCreate" } } } },
        responses: { "201": { $ref: "#/components/responses/CourtSessionBatch" }, "400": apiErrorResponse, "403": apiErrorResponse },
      },
    },
    "/api/v1/admin/court-sessions/{id}": {
      patch: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/Id" }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/SessionCreate" } } } },
        responses: { "200": { $ref: "#/components/responses/CourtSession" }, "400": apiErrorResponse, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/admin/court-sessions/{id}/lock": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/Id" }],
        responses: { "204": { description: "Ranking order frozen" }, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/admin/court-sessions/{id}/capacity": {
      patch: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/Id" }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/Capacity" } } } },
        responses: { "200": { $ref: "#/components/responses/CourtSession" }, "400": apiErrorResponse, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/admin/court-sessions/{id}/cancel": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/Id" }],
        requestBody: { required: false, content: { "application/json": { schema: { $ref: "#/components/schemas/Cancel" } } } },
        responses: { "204": { description: "Session cancelled and outbox notification queued" }, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/wallet": {
      get: {
        tags: ["wallet"],
        security: sessionSecurity,
        responses: { "200": { $ref: "#/components/responses/Wallet" }, "401": apiErrorResponse, "404": apiErrorResponse },
      },
    },
    "/api/v1/admin/wallets/{userId}/topup": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, idempotencyHeader, { $ref: "#/components/parameters/UserId" }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/WalletTopUp" } } } },
        responses: { "200": { $ref: "#/components/responses/Wallet" }, "400": apiErrorResponse, "401": apiErrorResponse, "403": apiErrorResponse, "404": apiErrorResponse },
      },
    },
    "/api/v1/admin/wallets/{userId}": {
      get: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [{ $ref: "#/components/parameters/UserId" }],
        responses: { "200": { $ref: "#/components/responses/Wallet" }, "401": apiErrorResponse, "403": apiErrorResponse, "404": apiErrorResponse },
      },
    },
    "/api/v1/admin/wallets/topup": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, idempotencyHeader],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/WalletBatchTopUp" } } } },
        responses: { "200": { description: "Atomic top-up result for each member", content: { "application/json": { schema: { type: "array", items: { $ref: "#/components/schemas/WalletBatchTopUpResult" } } } } }, "400": apiErrorResponse, "401": apiErrorResponse, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/admin/wallets/refund": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, idempotencyHeader],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/WalletBatchRefund" } } } },
        responses: { "200": { description: "Atomic refund result for each member", content: { "application/json": { schema: { type: "array", items: { $ref: "#/components/schemas/WalletBatchTopUpResult" } } } } }, "400": apiErrorResponse, "401": apiErrorResponse, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/admin/check-ins": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, idempotencyHeader],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CheckIn" } } } },
        responses: { "200": { $ref: "#/components/responses/CheckIn" }, "400": apiErrorResponse, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/notifications": {
      get: {
        tags: ["notifications"],
        security: sessionSecurity,
        responses: { "200": { $ref: "#/components/responses/Notifications" }, "401": apiErrorResponse },
      },
      delete: {
        tags: ["notifications"],
        security: sessionSecurity,
        parameters: [csrfHeader],
        responses: { "204": { description: "All notifications removed for the current user" }, "401": apiErrorResponse, "403": apiErrorResponse },
      },
    },
    "/api/v1/notifications/read-all": {
      post: {
        tags: ["notifications"],
        security: sessionSecurity,
        parameters: [csrfHeader],
        responses: { "204": { description: "All notifications marked read for the current user" }, "401": apiErrorResponse, "403": apiErrorResponse },
      },
    },
    "/api/v1/notifications/{notificationId}/read": {
      post: {
        tags: ["notifications"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/NotificationId" }],
        responses: { "204": { description: "Notification marked read" }, "403": apiErrorResponse, "404": apiErrorResponse },
      },
    },
    "/api/v1/notifications/{notificationId}": {
      delete: {
        tags: ["notifications"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/NotificationId" }],
        responses: { "204": { description: "Notification removed for the current user" }, "401": apiErrorResponse, "403": apiErrorResponse, "404": apiErrorResponse },
      },
    },
    "/api/v1/admin/notifications": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/NotificationPublish" } } } },
        responses: { "201": { $ref: "#/components/responses/NotificationPublish" }, "400": apiErrorResponse, "403": apiErrorResponse },
      },
    },
    "/api/v1/competitions": {
      get: {
        tags: ["competitions"],
        responses: { "200": { $ref: "#/components/responses/Competitions" } },
      },
    },
    "/api/v1/admin/competitions": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CompetitionCreate" } } } },
        responses: { "201": { $ref: "#/components/responses/Competition" }, "400": apiErrorResponse, "403": apiErrorResponse },
      },
    },
    "/api/v1/admin/competitions/{competitionId}": {
      patch: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/CompetitionId" }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CompetitionCreate" } } } },
        responses: { "200": { $ref: "#/components/responses/Competition" }, "400": apiErrorResponse, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/admin/competitions/{competitionId}/archive": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/CompetitionId" }],
        responses: { "204": { description: "Competition archived" }, "403": apiErrorResponse, "404": apiErrorResponse },
      },
    },
    "/api/v1/admin/users/{userId}/role": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/UserId" }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/RoleChange" } } } },
        responses: { "204": { description: "Role changed and audit logged" }, "400": apiErrorResponse, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/admin/users": {
      get: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [{ name: "search", in: "query", required: false, schema: { type: "string", maxLength: 100 } }],
        responses: { "200": { $ref: "#/components/responses/AdminUsers" }, "403": apiErrorResponse },
      },
    },
    "/api/v1/admin/dashboard": {
      get: {
        tags: ["admin"],
        security: sessionSecurity,
        responses: { "200": { $ref: "#/components/responses/AdminDashboard" }, "403": apiErrorResponse },
      },
    },
    "/api/v1/admin/dashboard/details": {
      get: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [{ name: "section", in: "query", required: true, schema: { type: "string", enum: ["USERS", "SESSIONS", "RESERVATIONS", "PENALTIES"] } }],
        responses: { "200": { description: "Selected dashboard details", content: { "application/json": { schema: { $ref: "#/components/schemas/AdminDashboardDetails" } } } }, "400": apiErrorResponse, "403": apiErrorResponse },
      },
    },
    "/api/v1/admin/penalties/{penaltyId}/reset": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, { name: "penaltyId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/PenaltyReset" } } } },
        responses: { "204": { description: "Penalty reset" }, "400": apiErrorResponse, "403": apiErrorResponse, "404": apiErrorResponse, "409": apiErrorResponse },
      },
    },
    "/api/v1/admin/court-sessions/{id}/details": {
      get: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [{ $ref: "#/components/parameters/Id" }],
        responses: { "200": { description: "Session reservations, payments, check-ins and audit logs", content: { "application/json": { schema: { $ref: "#/components/schemas/AdminSessionDetails" } } } }, "403": apiErrorResponse, "404": apiErrorResponse },
      },
    },
    "/api/v1/admin/users/{userId}/activity": {
      get: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [{ $ref: "#/components/parameters/UserId" }],
        responses: { "200": { description: "Member reservations, payments, wallet and audit activity", content: { "application/json": { schema: { $ref: "#/components/schemas/AdminUserActivity" } } } }, "403": apiErrorResponse, "404": apiErrorResponse },
      },
    },
    "/api/v1/admin/audit-logs": {
      get: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [
          { name: "entityType", in: "query", required: false, schema: { type: "string", maxLength: 100 } },
          { name: "entityId", in: "query", required: false, schema: { type: "string", maxLength: 100 } },
          { name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 200, default: 100 } },
        ],
        responses: { "200": { description: "Audit log entries", content: { "application/json": { schema: { type: "array", items: { $ref: "#/components/schemas/AdminAuditLog" } } } } }, "403": apiErrorResponse },
      },
    },
    "/api/v1/admin/competitions/{competitionId}/attachment-upload-url": {
      post: {
        tags: ["admin"],
        security: sessionSecurity,
        parameters: [csrfHeader, { $ref: "#/components/parameters/CompetitionId" }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/UploadRequest" } } } },
        responses: { "200": { $ref: "#/components/responses/SignedUpload" }, "400": apiErrorResponse, "403": apiErrorResponse, "404": apiErrorResponse },
      },
    },
    "/internal/jobs/no-show": {
      post: {
        tags: ["internal"],
        security: [{ internalJob: [] }],
        responses: { "200": { $ref: "#/components/responses/NoShowJob" }, "401": apiErrorResponse },
      },
    },
    "/internal/jobs/email": {
      post: {
        tags: ["internal"],
        security: [{ internalJob: [] }],
        responses: { "200": { $ref: "#/components/responses/EmailJob" }, "401": apiErrorResponse },
      },
    },
    "/internal/jobs/cleanup": {
      post: {
        tags: ["internal"],
        security: [{ internalJob: [] }],
        responses: { "200": { $ref: "#/components/responses/CleanupJob" }, "401": apiErrorResponse },
      },
    },
  },
  components: {
    securitySchemes: {
      session: { type: "apiKey", in: "cookie", name: "ncu_mis_session" },
      internalJob: { type: "http", scheme: "bearer" },
    },
    parameters: {
      Id: { name: "id", in: "path", required: true, schema: { type: "string", minLength: 1, maxLength: 100 } },
      ReservationId: { name: "reservationId", in: "path", required: true, schema: { type: "string", minLength: 1, maxLength: 100 } },
      UserId: { name: "userId", in: "path", required: true, schema: { type: "string", minLength: 1, maxLength: 100 } },
      EntryId: { name: "entryId", in: "path", required: true, schema: { type: "string", minLength: 1, maxLength: 100 } },
      CodeId: { name: "codeId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
      NotificationId: { name: "notificationId", in: "path", required: true, schema: { type: "string", minLength: 1, maxLength: 100 } },
      CompetitionId: { name: "competitionId", in: "path", required: true, schema: { type: "string", minLength: 1, maxLength: 100 } },
    },
    responses: {
      ApiError: { description: "Structured API error envelope", content: { "application/json": { schema: { $ref: "#/components/schemas/ApiError" } } } },
      Health: { description: "Healthy", content: { "application/json": { schema: { $ref: "#/components/schemas/Health" } } } },
      Me: { description: "Current user", content: { "application/json": { schema: { $ref: "#/components/schemas/Me" } } } },
      Membership: { description: "Membership status", content: { "application/json": { schema: { $ref: "#/components/schemas/Membership" } } } },
      PremiumCode: { description: "Raw Premium code", content: { "application/json": { schema: { $ref: "#/components/schemas/PremiumCode" } } } },
      CourtSession: { description: "Court session", content: { "application/json": { schema: { $ref: "#/components/schemas/CourtSession" } } } },
      CourtSessions: { description: "Open court sessions", content: { "application/json": { schema: { type: "array", items: { $ref: "#/components/schemas/CourtSession" } } } } },
      CourtSessionParticipants: { description: "Names and ranking status for an upcoming open session", content: { "application/json": { schema: { $ref: "#/components/schemas/CourtSessionParticipants" } } } },
      CourtSessionBatch: { description: "Created one-hour court sessions", content: { "application/json": { schema: { type: "array", items: { $ref: "#/components/schemas/CourtSession" } } } } },
      Reservation: { description: "Reservation", content: { "application/json": { schema: { $ref: "#/components/schemas/Reservation" } } } },
      CreatedReservation: { description: "Reservation with one-time opaque QR token", content: { "application/json": { schema: { $ref: "#/components/schemas/CreatedReservation" } } } },
      Reservations: { description: "Member reservations", content: { "application/json": { schema: { type: "array", items: { $ref: "#/components/schemas/Reservation" } } } } },
      Wallet: { description: "Wallet and immutable ledger", content: { "application/json": { schema: { $ref: "#/components/schemas/Wallet" } } } },
      CheckIn: { description: "Check-in and payment result", content: { "application/json": { schema: { $ref: "#/components/schemas/CheckInResult" } } } },
      Notifications: { description: "In-app notifications", content: { "application/json": { schema: { type: "array", items: { $ref: "#/components/schemas/Notification" } } } } },
      NotificationPublish: { description: "Published notification summary", content: { "application/json": { schema: { $ref: "#/components/schemas/NotificationPublishResult" } } } },
      Competition: { description: "Competition", content: { "application/json": { schema: { $ref: "#/components/schemas/Competition" } } } },
      Competitions: { description: "Published competitions", content: { "application/json": { schema: { type: "array", items: { $ref: "#/components/schemas/Competition" } } } } },
      SignedUpload: { description: "Short-lived signed upload URL", content: { "application/json": { schema: { $ref: "#/components/schemas/SignedUpload" } } } },
      NoShowJob: { description: "No-show job summary", content: { "application/json": { schema: { $ref: "#/components/schemas/NoShowJob" } } } },
      EmailJob: { description: "Email delivery batch summary", content: { "application/json": { schema: { $ref: "#/components/schemas/EmailJob" } } } },
      CleanupJob: { description: "Expired session and competition cleanup summary", content: { "application/json": { schema: { $ref: "#/components/schemas/CleanupJob" } } } },
      AdminDashboard: { description: "Admin operational summary", content: { "application/json": { schema: { $ref: "#/components/schemas/AdminDashboard" } } } },
      AdminUsers: { description: "Users available for admin operations", content: { "application/json": { schema: { type: "array", items: { $ref: "#/components/schemas/AdminUser" } } } } },
      CashSummary: { description: "Cash ledger summary", content: { "application/json": { schema: { $ref: "#/components/schemas/CashSummary" } } } },
    },
    schemas: {
      ApiError: {
        type: "object",
        required: ["error"],
        properties: {
          error: {
            type: "object",
            required: ["code", "message", "details", "requestId"],
            properties: {
              code: { type: "string" },
              message: { type: "string" },
              details: { type: "object", additionalProperties: true },
              requestId: { type: "string" },
            },
          },
        },
      },
      Health: { type: "object", required: ["status"], properties: { status: { type: "string", enum: ["ok"] } } },
      PortalProfile: {
        type: "object",
        required: ["identifier", "chineseName", "studentId", "academyRecords", "facultyRecords", "department", "grade", "email"],
        properties: {
          identifier: { type: "string", nullable: true },
          chineseName: { type: "string", nullable: true },
          studentId: { type: "string", nullable: true },
          academyRecords: { type: "object", nullable: true, additionalProperties: true },
          facultyRecords: { type: "object", nullable: true, additionalProperties: true },
          department: { type: "string", nullable: true },
          grade: { type: "string", nullable: true },
          email: { type: "string", format: "email", nullable: true },
        },
      },
      Membership: {
        type: "object",
        required: ["tier", "expiresAt"],
        properties: {
          tier: { type: "string", enum: ["NORMAL", "PREMIUM"] },
          expiresAt: { type: "string", format: "date-time", nullable: true },
          expectedGraduationAt: { type: "string", format: "date-time", nullable: true },
        },
      },
      Me: {
        type: "object",
        required: ["id", "role", "membership", "portal"],
        properties: {
          id: { type: "string" },
          role: { type: "string", enum: ["MEMBER", "ADMIN", "SUPER_ADMIN"] },
          membership: { $ref: "#/components/schemas/Membership" },
          portal: { $ref: "#/components/schemas/PortalProfile" },
          violationSummary: { $ref: "#/components/schemas/ViolationSummary" },
        },
      },
      ViolationSummary: {
        type: "object",
        required: ["recentCount", "noShowCount", "lateCancelCount", "activePenaltyEndsAt"],
        properties: {
          recentCount: { type: "integer", minimum: 0 },
          noShowCount: { type: "integer", minimum: 0 },
          lateCancelCount: { type: "integer", minimum: 0 },
          activePenaltyEndsAt: { type: "string", format: "date-time", nullable: true },
        },
      },
      PremiumCodeRedeem: { type: "object", required: ["code"], properties: { code: { type: "string", minLength: 1, maxLength: 128 } } },
      PremiumCodeCreate: {
        type: "object",
        required: ["grant"],
        properties: {
          grant: { type: "string", enum: ["PREMIUM_MEMBERSHIP", "ADMIN_ROLE", "SUPER_ADMIN_ROLE"] },
          recipientUserId: { type: "string", format: "uuid", description: "管理員角色入會碼必須指定的 Portal 會員。" },
        },
      },
      PremiumCodeBatch: {
        type: "object",
        required: ["grant", "count"],
        properties: {
          grant: { type: "string", enum: ["PREMIUM_MEMBERSHIP", "ADMIN_ROLE", "SUPER_ADMIN_ROLE"] },
          count: { type: "integer", minimum: 1, maximum: 50 },
          recipientUserIds: { type: "array", minItems: 1, maxItems: 50, items: { type: "string", format: "uuid" }, description: "每組 code 綁定一位一般會員；管理員角色 code 必填，Premium code 可選" },
        },
      },
      PremiumCode: {
        type: "object",
        required: ["id", "code", "codePrefix", "grant", "expiresAt", "recipient", "emailStatus"],
        properties: {
          id: { type: "string", format: "uuid" },
          code: { type: "string" },
          codePrefix: { type: "string" },
          grant: { type: "string", enum: ["PREMIUM_MEMBERSHIP", "ADMIN_ROLE", "SUPER_ADMIN_ROLE"] },
          expiresAt: { type: "string", format: "date-time" },
          recipient: { allOf: [{ $ref: "#/components/schemas/MembershipCodeRecipient" }], nullable: true },
          emailStatus: { $ref: "#/components/schemas/MembershipCodeEmailStatus" },
        },
      },
      PremiumCodeRecord: {
        type: "object",
        required: ["id", "code", "codePrefix", "grant", "status", "expiresAt", "createdAt", "redeemedAt", "revokedAt", "recipient", "emailStatus"],
        properties: {
          id: { type: "string", format: "uuid" },
          code: { type: "string", nullable: true },
          codePrefix: { type: "string" },
          grant: { type: "string", enum: ["PREMIUM_MEMBERSHIP", "ADMIN_ROLE", "SUPER_ADMIN_ROLE"] },
          status: { type: "string", enum: ["UNUSED", "REDEEMED", "REVOKED"] },
          expiresAt: { type: "string", format: "date-time", nullable: true },
          createdAt: { type: "string", format: "date-time" },
          redeemedAt: { type: "string", format: "date-time", nullable: true },
          revokedAt: { type: "string", format: "date-time", nullable: true },
          recipient: { allOf: [{ $ref: "#/components/schemas/MembershipCodeRecipient" }], nullable: true },
          emailStatus: { $ref: "#/components/schemas/MembershipCodeEmailStatus" },
        },
      },
      MembershipCodeRecipient: {
        type: "object",
        required: ["userId", "name", "email"],
        properties: {
          userId: { type: "string", format: "uuid" },
          name: { type: "string" },
          email: { type: "string", format: "email", nullable: true },
        },
      },
      MembershipCodeEmailStatus: {
        type: "string",
        enum: ["NOT_REQUESTED", "PENDING", "PROCESSING", "SENT", "FAILED", "SKIPPED_NO_EMAIL"],
      },
      CashLedgerEntry: {
        type: "object",
        required: ["id", "kind", "direction", "amount", "userId", "userName", "description", "occurredAt", "operatorAdminId", "status", "voidedAt", "voidedById", "voidReason", "replacementOfId"],
        properties: {
          id: { type: "string", format: "uuid" },
          kind: { type: "string", enum: ["TOKEN_TOPUP", "TOKEN_REFUND", "BALL_PURCHASE", "COURT_RENTAL", "OTHER_INCOME", "OTHER_EXPENSE"] },
          direction: { type: "string", enum: ["INCOME", "EXPENSE"] },
          amount: { type: "integer", minimum: 1 },
          userId: { type: "string", format: "uuid", nullable: true },
          userName: { type: "string", nullable: true },
          description: { type: "string", nullable: true },
          occurredAt: { type: "string", format: "date-time" },
          operatorAdminId: { type: "string", format: "uuid" },
          status: { type: "string", enum: ["ACTIVE", "VOIDED"] },
          voidedAt: { type: "string", format: "date-time", nullable: true },
          voidedById: { type: "string", format: "uuid", nullable: true },
          voidReason: { type: "string", nullable: true },
          replacementOfId: { type: "string", format: "uuid", nullable: true },
        },
      },
      CashSummary: {
        type: "object",
        required: ["income", "expense", "balance", "entries"],
        properties: {
          income: { type: "integer", minimum: 0 },
          expense: { type: "integer", minimum: 0 },
          balance: { type: "integer" },
          entries: { type: "array", items: { $ref: "#/components/schemas/CashLedgerEntry" } },
        },
      },
      CashEntry: {
        type: "object",
        required: ["kind", "amount"],
        properties: {
          kind: { type: "string", enum: ["TOKEN_TOPUP", "BALL_PURCHASE", "COURT_RENTAL", "OTHER_INCOME", "OTHER_EXPENSE"] },
          amount: { type: "integer", minimum: 1, maximum: 1000000 },
          userId: { type: "string", format: "uuid" },
          description: { type: "string", maxLength: 500 },
          occurredAt: { type: "string", format: "date-time" },
        },
      },
      CashVoid: {
        type: "object",
        required: ["reason"],
        properties: { reason: { type: "string", minLength: 1, maxLength: 500 } },
      },
      PenaltyReset: {
        type: "object",
        required: ["reason"],
        properties: { reason: { type: "string", minLength: 1, maxLength: 500 } },
      },
      CashCorrection: {
        type: "object",
        required: ["kind", "amount", "reason"],
        properties: {
          kind: { type: "string", enum: ["TOKEN_TOPUP", "BALL_PURCHASE", "COURT_RENTAL", "OTHER_INCOME", "OTHER_EXPENSE"] },
          amount: { type: "integer", minimum: 1, maximum: 1000000 },
          userId: { type: "string", format: "uuid" },
          description: { type: "string", maxLength: 500 },
          occurredAt: { type: "string", format: "date-time" },
          reason: { type: "string", minLength: 1, maxLength: 500 },
        },
      },
      CourtSession: {
        type: "object",
        required: ["id", "startsAt", "endsAt", "courtCount", "capacity", "pricing", "status"],
        properties: {
          id: { type: "string", format: "uuid" },
          startsAt: { type: "string", format: "date-time" },
          endsAt: { type: "string", format: "date-time" },
          courtCount: { type: "integer", minimum: 1 },
          capacity: { type: "integer", minimum: 1 },
          pricing: {
            type: "object",
            required: ["normalHourlyFee", "premiumHourlyFee"],
            properties: {
              normalHourlyFee: { type: "integer", minimum: 0 },
              premiumHourlyFee: { type: "integer", minimum: 0 },
            },
          },
          status: { type: "string", enum: ["OPEN", "CANCELLED"] },
          adminParticipation: { type: "boolean", description: "Whether the current admin has joined this session" },
        },
      },
      SessionParticipant: {
        type: "object",
        required: ["id", "name", "kind", "status", "rank", "waitlistPosition"],
        properties: {
          id: { type: "string", description: "Opaque participant identifier used only for list rendering" },
          name: { type: "string" },
          kind: { type: "string", enum: ["MEMBER", "ADMIN"] },
          status: { type: "string", enum: ["CONFIRMED", "WAITLISTED", "PARTICIPATING"] },
          rank: { type: "integer", minimum: 1, nullable: true },
          waitlistPosition: { type: "integer", minimum: 1, nullable: true },
        },
      },
      CourtSessionParticipants: {
        type: "object",
        required: ["sessionId", "participants"],
        properties: {
          sessionId: { type: "string", format: "uuid" },
          participants: { type: "array", items: { $ref: "#/components/schemas/SessionParticipant" } },
        },
      },
      Reservation: {
        type: "object",
        required: ["id", "bookingGroupId", "courtSessionId", "status", "rank", "waitlistPosition", "startsAt", "endsAt", "fee", "paymentPreference"],
        properties: {
          id: { type: "string", format: "uuid" },
          bookingGroupId: { type: "string", format: "uuid" },
          courtSessionId: { type: "string", format: "uuid" },
          status: { type: "string", enum: ["CONFIRMED", "WAITLISTED", "CANCELLED", "CHECKED_IN", "NO_SHOW", "SESSION_CANCELLED"] },
          rank: { type: "integer", minimum: 1, nullable: true },
          waitlistPosition: { type: "integer", minimum: 1, nullable: true },
          startsAt: { type: "string", format: "date-time" },
          endsAt: { type: "string", format: "date-time" },
          fee: { type: "integer", minimum: 0 },
          paymentPreference: { type: "string", enum: ["TOKEN", "CASH"] },
          cancelledAt: { type: "string", format: "date-time" },
          qrToken: { type: "string", description: "Returned only to the authenticated owner on reservation create/list responses" },
        },
      },
      CreatedReservation: {
        allOf: [
          { $ref: "#/components/schemas/Reservation" },
          { type: "object", required: ["qrToken"], properties: { qrToken: { type: "string", minLength: 1 } } },
        ],
      },
      ReservationCreate: {
        type: "object",
        required: ["paymentPreference"],
        properties: { paymentPreference: { type: "string", enum: ["TOKEN", "CASH"] } },
      },
      SessionCreate: {
        type: "object",
        required: ["startsAt", "endsAt", "courtCount"],
        properties: {
          startsAt: { type: "string", format: "date-time" },
          endsAt: { type: "string", format: "date-time" },
          courtCount: { type: "integer", minimum: 1, maximum: 100 },
        },
      },
      Capacity: { type: "object", required: ["capacity"], properties: { capacity: { type: "integer", minimum: 1, maximum: 1000 } } },
      Cancel: { type: "object", properties: { reason: { type: "string", maxLength: 200 } } },
      WalletTransaction: {
        type: "object",
        required: ["id", "amount", "balanceAfter", "type", "reason", "createdAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          amount: { type: "integer" },
          balanceAfter: { type: "integer", minimum: 0 },
          type: { type: "string" },
          reason: { type: "string", nullable: true },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      Wallet: {
        type: "object",
        required: ["balance", "transactions"],
        properties: { balance: { type: "integer", minimum: 0 }, transactions: { type: "array", items: { $ref: "#/components/schemas/WalletTransaction" } } },
      },
      WalletTopUp: { type: "object", required: ["amount"], properties: { amount: { type: "integer", minimum: 1, maximum: 1000000 }, reason: { type: "string", maxLength: 200 } } },
      WalletBatchTopUp: { type: "object", required: ["userIds", "amount"], properties: { userIds: { type: "array", minItems: 1, maxItems: 100, uniqueItems: true, items: { type: "string", format: "uuid" } }, amount: { type: "integer", minimum: 1, maximum: 1000000 }, reason: { type: "string", maxLength: 200 } } },
      WalletBatchRefund: { type: "object", required: ["userIds", "amount"], properties: { userIds: { type: "array", minItems: 1, maxItems: 100, uniqueItems: true, items: { type: "string", format: "uuid" } }, amount: { type: "integer", minimum: 1, maximum: 1000000 } } },
      WalletBatchTopUpResult: { type: "object", required: ["userId", "wallet"], properties: { userId: { type: "string", format: "uuid" }, wallet: { $ref: "#/components/schemas/Wallet" } } },
      CheckIn: {
        type: "object",
        required: ["qrToken"],
        properties: { qrToken: { type: "string", minLength: 1, maxLength: 512 }, reservationIds: { type: "array", maxItems: 100, items: { type: "string", maxLength: 100 } } },
      },
      CheckInResult: {
        type: "object",
        required: ["checkInIds", "method", "tokenAmount", "cashAmount", "nextBalance"],
        properties: {
          checkInIds: { type: "array", items: { type: "string", format: "uuid" } },
          method: { type: "string", enum: ["TOKEN", "CASH", "ADMIN_EXEMPT"] },
          tokenAmount: { type: "integer", minimum: 0 },
          cashAmount: { type: "integer", minimum: 0 },
          nextBalance: { type: "integer", minimum: 0 },
        },
      },
      Notification: {
        type: "object",
        required: ["id", "title", "body", "important", "createdAt", "readAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          title: { type: "string" },
          body: { type: "string" },
          important: { type: "boolean" },
          createdAt: { type: "string", format: "date-time" },
          readAt: { type: "string", format: "date-time", nullable: true },
        },
      },
      NotificationPublish: {
        type: "object",
        required: ["audience", "title", "body"],
        properties: {
          audience: { type: "string", enum: ["ALL_USERS", "PREMIUM_MEMBERS", "NORMAL_MEMBERS", "SESSION_RESERVERS", "INDIVIDUAL"] },
          individualUserId: { type: "string" },
          individualUserIds: { type: "array", minItems: 1, maxItems: 100, uniqueItems: true, items: { type: "string" } },
          courtSessionId: { type: "string" },
          title: { type: "string", minLength: 1, maxLength: 200 },
          body: { type: "string", minLength: 1, maxLength: 10000 },
          important: { type: "boolean", default: false },
        },
      },
      NotificationPublishResult: { type: "object", required: ["id", "recipientCount"], properties: { id: { type: "string", format: "uuid" }, recipientCount: { type: "integer", minimum: 0 } } },
      Competition: {
        type: "object",
        required: ["id", "title", "category", "description", "startsAt", "location", "registrationUrl", "coverObjectPath", "publishedAt", "archivedAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          title: { type: "string" },
          category: { type: "string" },
          description: { type: "string" },
          startsAt: { type: "string", format: "date-time" },
          location: { type: "string", nullable: true },
          registrationUrl: { type: "string", format: "uri", nullable: true },
          coverObjectPath: { type: "string", nullable: true },
          publishedAt: { type: "string", format: "date-time", nullable: true },
          archivedAt: { type: "string", format: "date-time", nullable: true },
        },
      },
      CompetitionCreate: {
        type: "object",
        required: ["title", "category", "description", "startsAt"],
        properties: {
          title: { type: "string", minLength: 1, maxLength: 200 },
          category: { type: "string", minLength: 1, maxLength: 100 },
          description: { type: "string", minLength: 1, maxLength: 20000 },
          startsAt: { type: "string", format: "date-time" },
          location: { type: "string", maxLength: 200 },
          registrationUrl: { type: "string", maxLength: 2000, format: "uri" },
          publish: { type: "boolean", default: false },
        },
      },
      RoleChange: { type: "object", required: ["role"], properties: { role: { type: "string", enum: ["MEMBER", "ADMIN", "SUPER_ADMIN"] } } },
      UploadRequest: {
        type: "object",
        required: ["fileName", "contentType", "sizeBytes"],
        properties: {
          fileName: { type: "string", minLength: 1, maxLength: 200 },
          contentType: { type: "string", enum: ["image/jpeg", "image/png", "image/webp", "application/pdf"] },
          sizeBytes: { type: "integer", minimum: 1, maximum: 5242880 },
        },
      },
      SignedUpload: {
        type: "object",
        required: ["objectPath", "uploadUrl", "expiresAt"],
        properties: { objectPath: { type: "string" }, uploadUrl: { type: "string", format: "uri" }, expiresAt: { type: "string", format: "date-time" } },
      },
      NoShowJob: {
        type: "object",
        required: ["scanned", "changed", "penaltiesCreated"],
        properties: { scanned: { type: "integer", minimum: 0 }, changed: { type: "integer", minimum: 0 }, penaltiesCreated: { type: "integer", minimum: 0 } },
      },
      EmailJob: {
        type: "object",
        required: ["scanned", "sent", "failed"],
        properties: { scanned: { type: "integer", minimum: 0 }, sent: { type: "integer", minimum: 0 }, failed: { type: "integer", minimum: 0 } },
      },
      CleanupJob: {
        type: "object",
        required: ["sessionsScanned", "sessionsChanged", "competitionsScanned", "competitionsChanged"],
        properties: {
          sessionsScanned: { type: "integer", minimum: 0 },
          sessionsChanged: { type: "integer", minimum: 0 },
          competitionsScanned: { type: "integer", minimum: 0 },
          competitionsChanged: { type: "integer", minimum: 0 },
        },
      },
      AdminDashboard: {
        type: "object",
        required: ["users", "courtSessions", "reservations", "activePenalties", "pendingOutboxJobs", "accounting", "recentSessions", "recentCompetitions"],
        properties: {
          users: { type: "object", required: ["total", "admins", "premium"], properties: { total: { type: "integer" }, admins: { type: "integer" }, premium: { type: "integer" } } },
          courtSessions: { type: "object", required: ["open", "upcoming"], properties: { open: { type: "integer" }, upcoming: { type: "integer" } } },
          reservations: { type: "object", required: ["confirmed", "waitlisted"], properties: { confirmed: { type: "integer" }, waitlisted: { type: "integer" } } },
          activePenalties: { type: "integer" },
          pendingOutboxJobs: { type: "integer" },
          accounting: {
            type: "object",
            required: ["income", "expense", "balance", "recentEntries"],
            properties: {
              income: { type: "integer", minimum: 0 },
              expense: { type: "integer", minimum: 0 },
              balance: { type: "integer" },
              recentEntries: { type: "array", items: { $ref: "#/components/schemas/CashLedgerEntry" } },
            },
          },
          recentSessions: { type: "array", items: { $ref: "#/components/schemas/CourtSession" } },
          recentCompetitions: { type: "array", items: { $ref: "#/components/schemas/Competition" } },
        },
      },
      AdminUser: {
        type: "object",
        required: ["id", "role", "membershipTier", "displayName", "chineseName", "studentId", "department", "grade", "email"],
        properties: {
          id: { type: "string", format: "uuid" },
          role: { type: "string", enum: ["MEMBER", "ADMIN", "SUPER_ADMIN"] },
          membershipTier: { type: "string", enum: ["NORMAL", "PREMIUM"] },
          displayName: { type: "string", nullable: true },
          chineseName: { type: "string", nullable: true },
          studentId: { type: "string", nullable: true },
          department: { type: "string", nullable: true },
          grade: { type: "string", nullable: true },
          email: { type: "string", format: "email", nullable: true },
        },
      },
      AdminReservationDetail: {
        type: "object",
        required: ["id", "userId", "userName", "studentId", "sessionId", "startsAt", "endsAt", "status", "rank", "waitlistPosition", "fee", "reservedAt", "cancelledAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          userId: { type: "string", format: "uuid" },
          userName: { type: "string" },
          studentId: { type: "string", nullable: true },
          sessionId: { type: "string", format: "uuid" },
          startsAt: { type: "string", format: "date-time" },
          endsAt: { type: "string", format: "date-time" },
          status: { type: "string", enum: ["CONFIRMED", "WAITLISTED", "CANCELLED", "CHECKED_IN", "NO_SHOW", "SESSION_CANCELLED"] },
          rank: { type: "integer", minimum: 1, nullable: true },
          waitlistPosition: { type: "integer", minimum: 1, nullable: true },
          fee: { type: "integer", minimum: 0 },
          reservedAt: { type: "string", format: "date-time" },
          cancelledAt: { type: "string", format: "date-time", nullable: true },
        },
      },
      AdminPenaltyDetail: {
        type: "object",
        required: ["id", "userId", "userName", "studentId", "type", "occurredAt", "startAt", "endAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          userId: { type: "string", format: "uuid" },
          userName: { type: "string" },
          studentId: { type: "string", nullable: true },
          type: { type: "string", enum: ["LATE_CANCEL", "NO_SHOW"] },
          occurredAt: { type: "string", format: "date-time" },
          startAt: { type: "string", format: "date-time" },
          endAt: { type: "string", format: "date-time" },
        },
      },
      AdminDashboardDetails: {
        type: "object",
        required: ["section", "users", "sessions", "reservations", "penalties"],
        properties: {
          section: { type: "string", enum: ["USERS", "SESSIONS", "RESERVATIONS", "PENALTIES"] },
          users: { type: "array", items: { $ref: "#/components/schemas/AdminUser" } },
          sessions: { type: "array", items: { $ref: "#/components/schemas/CourtSession" } },
          reservations: { type: "array", items: { $ref: "#/components/schemas/AdminReservationDetail" } },
          penalties: { type: "array", items: { $ref: "#/components/schemas/AdminPenaltyDetail" } },
        },
      },
      AdminPayment: {
        type: "object",
        required: ["id", "userId", "userName", "reservationIds", "method", "amount", "tokenAmount", "cashAmount", "operatorAdminId", "operatorName", "createdAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          userId: { type: "string", format: "uuid" },
          userName: { type: "string" },
          reservationIds: { type: "array", items: { type: "string", format: "uuid" } },
          method: { type: "string", enum: ["TOKEN", "CASH", "ADMIN_EXEMPT"] },
          amount: { type: "integer", minimum: 0 },
          tokenAmount: { type: "integer", minimum: 0 },
          cashAmount: { type: "integer", minimum: 0 },
          operatorAdminId: { type: "string", format: "uuid" },
          operatorName: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      AdminCheckIn: {
        type: "object",
        required: ["id", "reservationId", "userName", "method", "amount", "tokenAmount", "cashAmount", "operatorAdminId", "operatorName", "checkedInAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          reservationId: { type: "string", format: "uuid" },
          userName: { type: "string" },
          method: { type: "string", enum: ["TOKEN", "CASH", "ADMIN_EXEMPT"], nullable: true },
          amount: { type: "integer", minimum: 0 },
          tokenAmount: { type: "integer", minimum: 0 },
          cashAmount: { type: "integer", minimum: 0 },
          operatorAdminId: { type: "string", format: "uuid" },
          operatorName: { type: "string" },
          checkedInAt: { type: "string", format: "date-time" },
        },
      },
      AdminParticipation: {
        type: "object",
        required: ["id", "adminUserId", "adminName", "joinedAt", "cancelledAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          adminUserId: { type: "string", format: "uuid" },
          adminName: { type: "string" },
          joinedAt: { type: "string", format: "date-time" },
          cancelledAt: { type: "string", format: "date-time", nullable: true },
        },
      },
      AdminAuditLog: {
        type: "object",
        required: ["id", "action", "entityType", "entityId", "actorAdminId", "actorName", "before", "after", "requestId", "createdAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          action: { type: "string" },
          entityType: { type: "string" },
          entityId: { type: "string" },
          actorAdminId: { type: "string", format: "uuid", nullable: true },
          actorName: { type: "string", nullable: true },
          before: { nullable: true },
          after: { nullable: true },
          requestId: { type: "string", nullable: true },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      AdminSessionDetails: {
        type: "object",
        required: ["session", "reservations", "adminParticipations", "payments", "checkIns", "auditLogs"],
        properties: {
          session: { $ref: "#/components/schemas/CourtSession" },
          reservations: { type: "array", items: { $ref: "#/components/schemas/AdminReservationDetail" } },
          adminParticipations: { type: "array", items: { $ref: "#/components/schemas/AdminParticipation" } },
          payments: { type: "array", items: { $ref: "#/components/schemas/AdminPayment" } },
          checkIns: { type: "array", items: { $ref: "#/components/schemas/AdminCheckIn" } },
          auditLogs: { type: "array", items: { $ref: "#/components/schemas/AdminAuditLog" } },
        },
      },
      AdminWalletTransaction: {
        type: "object",
        required: ["id", "amount", "balanceBefore", "balanceAfter", "type", "reason", "createdAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          amount: { type: "integer" },
          balanceBefore: { type: "integer", minimum: 0 },
          balanceAfter: { type: "integer", minimum: 0 },
          type: { type: "string" },
          reason: { type: "string", nullable: true },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      AdminUserActivity: {
        type: "object",
        required: ["user", "reservations", "payments", "penalties", "walletTransactions", "auditLogs"],
        properties: {
          user: { $ref: "#/components/schemas/AdminUser" },
          reservations: { type: "array", items: { $ref: "#/components/schemas/AdminReservationDetail" } },
          payments: { type: "array", items: { $ref: "#/components/schemas/AdminPayment" } },
          penalties: { type: "array", items: { $ref: "#/components/schemas/AdminPenaltyDetail" } },
          walletTransactions: { type: "array", items: { $ref: "#/components/schemas/AdminWalletTransaction" } },
          auditLogs: { type: "array", items: { $ref: "#/components/schemas/AdminAuditLog" } },
        },
      },
    },
  },
} as const;
