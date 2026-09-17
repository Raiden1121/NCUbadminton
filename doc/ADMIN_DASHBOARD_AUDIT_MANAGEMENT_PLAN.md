# Admin 管理總覽與紀錄查閱 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 讓 Admin 登入後直接進入管理總覽，並可查看統計明細、管理場次／公告／現金帳、批次產生入會碼，以及查閱稽核、付款與預約關聯紀錄。

**Architecture:** 保留現有 modular monolith。Admin query service 以唯讀查詢組合 User、Reservation、Payment、CheckIn、Penalty、AuditLog 關聯；管理修改透過既有 domain store，以 soft archive／void 保留歷史與稽核。React 以 role-aware landing、可展開明細抽屜與固定高度可捲動清單呈現手機優先 UI。

**Tech Stack:** React 19、TypeScript、Vite、TanStack Query、Fastify、Zod、Prisma、PostgreSQL、Vitest、Playwright。

**Spec:** `doc/ADMIN_MOBILE_MEMBERSHIP_ACCOUNTING_DESIGN.md` 與本次對話確認的 Admin 管理需求。

## Global Constraints

- Admin 與 SUPER_ADMIN 登入後 landing route 為 `/admin`；一般會員仍以 `/` 為首頁。
- 所有 Admin read/write API 都必須通過 backend session、Admin role；unsafe methods 仍需 trusted Origin 與 CSRF。
- 場次與比賽過期後從前台／統計移除，但保留資料、關聯與 AuditLog；場次以 CANCELLED／封存語意處理，比賽使用 archivedAt。
- 現金帳不可直接破壞歷史；刪除為 VOID，編輯為 VOID 原紀錄並建立修正紀錄，摘要只計入 ACTIVE。
- 入會碼明碼不寫入資料庫、localStorage 或 log；批次結果只在 SPA 記憶體中跨頁保留，手動清除後不可恢復。
- QR token、付款冪等鍵與 Portal Identifier 不呈現在一般前端畫面或明細摘要。
- 手機 320px–430px 單欄、主要操作至少 44px、明細與長清單固定 max-height 並可捲動。
- 不執行 git add、commit、push 或部署。

---

### Task 1: Role-aware Admin landing and active navigation

**Files:**
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/lib/navigation.ts`
- Modify: `frontend/src/components/AppShell.tsx`
- Test: `frontend/tests/navigation.test.ts` and a route/landing test

**Interfaces:**
- `RoleAwareLandingPage` renders `<Navigate to="/admin" replace />` for `ADMIN`／`SUPER_ADMIN`, otherwise renders `HomePage`.
- Admin navigation marks only the exact `/admin` route active; `/admin/scan` must not activate `/admin`.

- [ ] **Step 1: Write failing landing and exact-active tests**

Cover an elevated user landing at `/admin`, a member landing at `/`, and the QR route not sharing the dashboard active state.

- [ ] **Step 2: Run targeted tests and observe the expected failure**

Run `npx vitest run frontend/tests/navigation.test.ts` and confirm the new behavior is absent.

- [ ] **Step 3: Add the role-aware route and exact matching**

Use `useCurrentUser()` in a landing component and set `end` on the Admin dashboard mobile `NavLink`; retain the existing desktop competition link and notification bell.

- [ ] **Step 4: Run the targeted tests and typecheck**

Run `npx vitest run frontend/tests/navigation.test.ts && npm run typecheck`.

---

### Task 2: Admin detail query contracts and read-only backend API

**Files:**
- Modify: `backend/src/modules/admin/application/admin-service.ts`
- Modify: `backend/src/modules/admin/infrastructure/prisma-admin-store.ts`
- Modify: `backend/src/app.ts`
- Modify: `backend/packages/api-contract/src/platform.ts`
- Modify: `backend/packages/api-contract/src/openapi.ts`
- Modify: `frontend/src/lib/api-client.ts`
- Test: `backend/tests/unit/prisma-admin-store.test.ts`, `backend/tests/integration/platform-routes.test.ts`, `frontend/tests/api-client.test.ts`

**Interfaces:**
- `getDashboardDetails(input: { section: "USERS" | "RESERVATIONS" | "PENALTIES"; limit?: number }): Promise<AdminDashboardDetails>`
- `getSessionDetails(input: { sessionId: string }): Promise<AdminSessionDetails>`
- `getUserActivity(input: { userId: string; limit?: number }): Promise<AdminUserActivity>`
- `listAuditLogs(input: { entityType?: string; entityId?: string; actorAdminId?: string; from?: Date; to?: Date; limit?: number }): Promise<AuditLogView[]>`
- Read endpoints: `GET /api/v1/admin/dashboard/details`, `GET /api/v1/admin/court-sessions/:id/details`, `GET /api/v1/admin/users/:userId/activity`, `GET /api/v1/admin/audit-logs`.

The detail view includes display names and safe IDs only. Reservations include session time, member, status, rank, waitlist position and fee. Penalties include member, violation type, occurrence and penalty window. Session details include participants, reservations, check-ins and linked payment method / amounts. Audit rows include action, entity, actor, before/after and createdAt; secrets and raw QR/code values are redacted.

- [ ] **Step 1: Write failing contract and store tests**

Cover member/penalty/reservation detail mapping, session payment linkage, user activity aggregation and Admin-only authorization.

- [ ] **Step 2: Run the targeted tests and observe the expected failure**

Run `npx vitest run backend/tests/unit/prisma-admin-store.test.ts backend/tests/integration/platform-routes.test.ts frontend/tests/api-client.test.ts`.

- [ ] **Step 3: Implement query types, Prisma includes and routes**

Keep queries paged with a bounded limit, use `requireAdmin`, serialize all dates, and never return QR tokens or code hashes.

- [ ] **Step 4: Run targeted tests and OpenAPI contract checks**

Run `npx vitest run backend/tests/unit/prisma-admin-store.test.ts backend/tests/integration/platform-routes.test.ts frontend/tests/api-client.test.ts backend/packages/api-contract/tests/openapi-contract.test.ts`.

---

### Task 3: Session and competition edit, archive, and expiry cleanup

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/src/modules/admin/application/cleanup-job.ts`
- Modify: `backend/src/modules/reservations/application/reservation-service.ts`
- Modify: `backend/src/modules/reservations/infrastructure/prisma-reservation-store.ts`
- Modify: `backend/src/modules/competition/application/competition-service.ts`
- Modify: `backend/src/modules/competition/infrastructure/prisma-competition-store.ts`
- Modify: `backend/src/modules/admin/application/admin-service.ts`
- Modify: `backend/src/app.ts`
- Modify: `backend/src/server.ts`
- Create: `backend/scripts/run-cleanup-job.ts`
- Test: reservation, competition, cleanup and platform integration tests

**Interfaces:**
- `updateSession(input: { sessionId: string; startsAt: Date; endsAt: Date; courtCount: number; actorAdminId: string }): Promise<CourtSessionView>`
- `archiveSession(input: { sessionId: string; actorAdminId: string; reason?: string }): Promise<void>`
- `updateCompetition(input: { competitionId: string; title: string; category: string; description: string; startsAt: Date; location?: string; registrationUrl?: string; actorAdminId: string }): Promise<CompetitionView>`
- `archiveCompetition(input: { competitionId: string; actorAdminId: string }): Promise<void>`
- `runCleanupJob(input: { now?: Date }): Promise<{ sessionsArchived: number; competitionsArchived: number }>`
- New writes: `PATCH /api/v1/admin/court-sessions/:id`, `DELETE /api/v1/admin/court-sessions/:id`, `PATCH /api/v1/admin/competitions/:competitionId`, `DELETE /api/v1/admin/competitions/:competitionId`.
- Internal job: `POST /internal/jobs/cleanup` with `INTERNAL_JOB_TOKEN`.

Only future, OPEN, unlocked sessions without active reservations/admin participation can be edited. Session archive reuses the cancellation state machine so active reservations receive the existing cancellation notification. Cleanup marks ended sessions CANCELLED and competitions with `archivedAt`; list/dashboard queries also exclude expired rows immediately so visibility does not depend on scheduler timing. Every mutation writes before/after AuditLog.

- [ ] **Step 1: Write failing lifecycle tests**

Cover future edit, locked/occupied edit rejection, archive preserving reservation history, expired session/competition cleanup, idempotent cleanup retry and dashboard exclusion.

- [ ] **Step 2: Run tests and observe the expected failure**

Run the new unit/integration files before implementing stores and routes.

- [ ] **Step 3: Implement transactional edit/archive and cleanup**

Reuse `assertWholeHourSession`, derive capacity as `courtCount * 8`, preserve reservation/payment/audit rows, and make repeated cleanup a no-op.

- [ ] **Step 4: Add the internal script and route**

Wire the cleanup application into `server.ts`; the local command is `npm --workspace backend run job:cleanup`.

- [ ] **Step 5: Run targeted tests and typecheck**

Run the lifecycle tests, `npm run typecheck`, and the OpenAPI contract test.

---

### Task 4: Accounting range filter and correction/void workflow

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Modify: `backend/src/modules/accounting/application/accounting-service.ts`
- Modify: `backend/src/modules/accounting/infrastructure/prisma-accounting-store.ts`
- Modify: `backend/src/app.ts`
- Modify: `backend/packages/api-contract/src/platform.ts`
- Modify: `backend/packages/api-contract/src/openapi.ts`
- Modify: `frontend/src/lib/api-client.ts`
- Test: accounting domain/store/routes and client tests

**Interfaces:**
- `CashLedgerStatus = ACTIVE | VOIDED`
- `getSummary(input: { from: Date; to: Date; includeVoided?: boolean }): Promise<CashSummaryView>`
- `voidCashEntry(input: { entryId: string; actorAdminId: string; reason?: string }): Promise<CashLedgerEntryView>`
- `correctCashEntry(input: { entryId: string; kind: CashLedgerKind; amount: number; userId?: string; description?: string; occurredAt?: Date; actorAdminId: string; idempotencyKey: string }): Promise<CashLedgerEntryView>`
- `GET /api/v1/admin/accounting/summary?range=7d|1m|1y`; `POST /api/v1/admin/accounting/entries/:id/void`; `PATCH /api/v1/admin/accounting/entries/:id`.

`TOKEN_TOPUP` and `TOKEN_REFUND` corrections must adjust the wallet in the same transaction and reject a correction that would produce a negative balance. Normal dashboard summaries exclude VOIDED entries; the detail API may show original and replacement links. Edits and deletes always write AuditLog before/after. `TOKEN_REFUND` is created only by the dedicated member refund operation, not by the general manual cash-entry form.

- [ ] **Step 1: Write failing correction and range tests**

Cover 7-day/1-month/1-year boundaries, void exclusion, corrected summaries, token top-up wallet consistency and duplicate idempotency protection.

- [ ] **Step 2: Run the targeted tests and observe the expected failure**

Run the accounting unit/integration tests before schema and store changes.

- [ ] **Step 3: Add status/correction fields and transaction logic**

Use `CashLedgerStatus`, `voidedAt`, `voidedById`, `voidReason` and `replacementOfId`; never physically delete a financial row.

- [ ] **Step 4: Add range parsing and API contracts**

Use UTC date boundaries on the backend and reject arbitrary ranges from the mobile shortcut UI unless explicitly supported by the contract.

- [ ] **Step 5: Run accounting tests and typecheck**

Run the accounting tests, all platform route tests and `npm run typecheck`.

---

### Task 5: Batch membership codes with safe cross-page display

**Files:**
- Modify: `backend/src/modules/membership/application/membership-service.ts`
- Modify: `backend/src/modules/membership/infrastructure/prisma-membership-store.ts`
- Modify: `backend/src/app.ts`
- Modify: `backend/packages/api-contract/src/platform.ts`
- Modify: `backend/packages/api-contract/src/openapi.ts`
- Modify: `frontend/src/lib/api-client.ts`
- Create: `frontend/src/lib/admin-code-vault.ts`
- Modify: `frontend/src/pages/AdminOperationsPage.tsx`
- Test: membership code store/routes/client and vault tests

**Interfaces:**
- `createCodes(input: { createdById: string; grant: MembershipCodeGrant; count: number; createdAt?: Date }): Promise<MembershipCodeView[]>`
- `listIssuedCodes(input: { createdById: string; status?: "UNUSED" | "REDEEMED" | "REVOKED" }): Promise<IssuedCodeSummary[]>`
- `clearIssuedCodes()` and `useIssuedCodes(): { codes: IssuedCodeView[]; clear: () => void }` keep plaintext only in the in-memory SPA vault.
- `POST /api/v1/admin/premium-codes/batch` returns an array of raw codes once; existing one-code endpoint delegates to count 1.

The UI offers count 1–50, a clear-display action, and per-code copy/share. Route navigation keeps the batch in the app-level vault; a full browser refresh clears it. The server stores hashes/prefix/status/expiry only. Issued records remain queryable by status without returning plaintext after the creation response.

- [ ] **Step 1: Write failing batch and vault tests**

Cover count validation, creator grant authorization, unique seven-day expiry, cross-page in-memory persistence, clear behavior and no localStorage access.

- [ ] **Step 2: Run the targeted tests and observe the expected failure**

Run membership code unit/integration and frontend client/vault tests.

- [ ] **Step 3: Implement transactional batch generation**

Generate each code independently, hash it before persistence, audit each row, and return plaintext only in the creation response.

- [ ] **Step 4: Add the app-level vault and share actions**

Use the Web Share API when available and always provide clipboard fallback; show expiry and per-code status without persisting plaintext.

- [ ] **Step 5: Run targeted tests and typecheck**

Run the membership tests, frontend tests and `npm run typecheck`.

---

### Task 6: Responsive Admin dashboard details and CRUD controls

**Files:**
- Modify: `frontend/src/pages/AdminDashboardPage.tsx`
- Modify: `frontend/src/pages/AdminOperationsPage.tsx`
- Modify: `frontend/src/pages/ReservationsPage.tsx`
- Modify: `frontend/src/styles.css`
- Modify: `frontend/src/lib/api-client.ts`
- Test: frontend dashboard/detail interaction tests and Playwright mobile smoke

**Interfaces:**
- Metric cards are buttons with `aria-controls` and open `AdminDetailDrawer` for users, reservations or penalties.
- Recent session, announcement and accounting rows expose `編輯`／`刪除`; each destructive action uses confirmation and displays the server result.
- Accounting shortcuts are `最近 7 天`、`最近 1 個月`、`最近 1 年`; selection refetches the summary and recent entries.

Use a desktop side drawer and a mobile bottom sheet/full-width panel. Lists use `max-height`, `overflow-y: auto`, preserved row actions and readable empty/loading/error states. No card changes layout when a title or description is long.

- [ ] **Step 1: Write failing component/client tests**

Cover metric detail opening, action labels, account range selection, long-content scrolling classes, mobile nav and no dashboard activation on `/admin/scan`.

- [ ] **Step 2: Implement query hooks and detail drawer**

Load details lazily, retain selected section state, close on backdrop／Escape, and invalidate the dashboard after mutations.

- [ ] **Step 3: Add CRUD controls and batch-code controls**

Use inline edit forms or a modal with date/hour inputs for sessions, a modal for competition fields, confirmation for archive/void, and copy/share buttons for each code.

- [ ] **Step 4: Apply mobile layout constraints**

Keep all actions at least 44px high, prevent horizontal overflow, and ensure fixed bottom navigation never covers drawer content.

- [ ] **Step 5: Run frontend tests and browser smoke**

Run frontend Vitest and Playwright at 390px and desktop width. Real Portal OAuth, real camera permission and production Scheduler remain separate checks.

---

### Task 7: Documentation, migration and full verification

**Files:**
- Modify: `doc/api-contract.md`
- Modify: `process.md`
- Modify: `doc/PORTAL_LOGIN_DEVELOPMENT.md`
- Modify: `doc/ADMIN_MOBILE_MEMBERSHIP_ACCOUNTING_DESIGN.md`
- Modify: `backend/scripts/smoke-db.ts`
- Create: Prisma migration for correction/cleanup fields

- [ ] **Step 1: Update API and operating docs**

Document read-only Admin detail endpoints, soft archive／void semantics, cleanup command, accounting ranges, batch code behavior and `db:studio` developer inspection.

- [ ] **Step 2: Extend database smoke fixtures**

Exercise detail queries, session/competition archive, accounting void/correction, batch code generation and cleanup retry; clean all temporary rows in `finally`.

- [ ] **Step 3: Run full verification**

Run `npm test`, `npm run typecheck`, `npm run build`, `git diff --check`, `npm --workspace backend run db:deploy` and `npm --workspace backend run smoke:db`.

- [ ] **Step 4: Inspect the final diff and report boundaries**

Report changed files, local verification, database migration status and any unverified real Portal／camera／cloud checks. Do not stage, commit, push or deploy.
