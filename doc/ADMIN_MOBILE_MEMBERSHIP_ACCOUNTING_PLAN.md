# Admin、會員碼、記帳與手機導覽 Implementation Plan

> For agentic workers: REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

Goal: 在現有 NCU MIS 羽球平台加入 SUPER_ADMIN、七日入會碼、Portal 畢業資格、現金記帳、Admin QR 掃描與手機優先導覽。

Architecture: 保留現有 modular monolith 與 Portal opaque session；用 domain service 處理角色、入會碼與畢業資格，用 Prisma transaction 處理 Wallet／現金帳一致性，React 以 role-aware layout 與 mobile-first forms 呈現功能。

Tech Stack: React 19、TypeScript、Vite、TanStack Query、Fastify、Zod、Prisma、PostgreSQL、Vitest、Playwright、@zxing/browser。

Spec: doc/ADMIN_MOBILE_MEMBERSHIP_ACCOUNTING_DESIGN.md

## Global Constraints

- 使用 root .env；不把 Portal secret、access token、入會碼明碼或 Gmail secret 寫入 log。
- UserRole 必須包含 MEMBER、ADMIN、SUPER_ADMIN。
- 入會碼建立後固定 7 天過期，且只能兌換一次。
- Admin authorization 必須由 backend 保護；frontend route 只提供 UX。
- 現金記帳只存在管理操作與管理總覽，不建立額外記帳頁。
- 手機底部 bar 不顯示比賽公告；會員 bar 固定四項：首頁、場地預約、錢包、個人資料；Admin bar 固定四項：管理總覽、管理操作、掃描 QR Code、個人資料。
- Wallet 與現金帳的互動必須在同一個 PostgreSQL transaction 內完成並具備冪等性。
- 不執行 git add、commit、push 或部署。

---

### Task 1: 建立角色與權限 domain

Files:
- Create: backend/src/modules/auth/domain/roles.ts
- Modify: backend/prisma/schema.prisma
- Modify: backend/packages/api-contract/src/auth.ts
- Modify: backend/packages/api-contract/src/openapi.ts
- Modify: backend/src/app.ts
- Modify: backend/src/modules/admin/application/admin-service.ts
- Modify: backend/src/modules/admin/infrastructure/prisma-admin-store.ts
- Modify: backend/src/modules/auth/application/provision-user.ts
- Modify: backend/src/modules/auth/infrastructure/prisma-auth-store.ts
- Modify: backend/src/modules/reservations/infrastructure/prisma-reservation-store.ts
- Modify: backend/src/modules/check-in/infrastructure/prisma-check-in-store.ts
- Modify: backend/src/modules/violations/infrastructure/prisma-violation-store.ts
- Modify: backend/src/modules/wallet/infrastructure/prisma-wallet-store.ts
- Modify: backend/scripts/bootstrap-admin.ts
- Test: backend/tests/unit/roles.test.ts and existing role/API tests

Interfaces:
- type UserRole = MEMBER | ADMIN | SUPER_ADMIN
- isAdminRole(role: UserRole): boolean
- isSuperAdminRole(role: UserRole): boolean
- requireAdmin accepts both elevated roles; role changes to ADMIN/SUPER_ADMIN require SUPER_ADMIN.

- [ ] Step 1: Write failing role tests

Cover SUPER_ADMIN/ADMIN recognition, MEMBER rejection, API contract parsing, and legacy bootstrap promotion from ADMIN to SUPER_ADMIN.

- [ ] Step 2: Run targeted tests to verify failure

Run: npx vitest run backend/tests/unit/roles.test.ts backend/tests/integration/platform-routes.test.ts
Expected: FAIL because the enum and policy helpers do not exist.

- [ ] Step 3: Add Prisma enum and central policy

Add SUPER_ADMIN to Prisma and contract schemas, implement roles.ts, update every existing role === ADMIN check to use isAdminRole, and keep first-login provisioning at MEMBER.

- [ ] Step 4: Update bootstrap and role authorization

Make admin:bootstrap -- 113403537 promote the target to SUPER_ADMIN when no SUPER_ADMIN exists, while keeping the audit record and one-time guard. Restrict role escalation and demotion according to the approved matrix.

- [ ] Step 5: Run targeted tests and typecheck

Run: npx vitest run backend/tests/unit/roles.test.ts backend/tests/integration/platform-routes.test.ts && npm run typecheck
Expected: PASS after Prisma client generation.

---

### Task 2: Sync Portal academic metadata and effective Premium membership

Files:
- Create: backend/src/modules/membership/domain/graduation.ts
- Modify: backend/src/modules/auth/domain/portal-identity.ts
- Modify: backend/src/modules/auth/infrastructure/prisma-auth-store.ts
- Modify: backend/src/modules/membership/application/membership-service.ts
- Modify: backend/src/modules/membership/infrastructure/prisma-membership-store.ts
- Modify: backend/src/modules/reservations/infrastructure/prisma-reservation-store.ts
- Modify: backend/src/modules/notifications/infrastructure/prisma-notification-store.ts
- Test: backend/tests/unit/graduation.test.ts, backend/tests/unit/portal-identity.test.ts, membership tests

Interfaces:
- parseExpectedGraduationAt(records: PortalRecord | null): Date | null
- effectiveMembership(input: { tier; premiumExpiresAt; expectedGraduationAt; now }): MembershipSnapshot
- NormalizedPortalIdentity.expectedGraduationAt: Date | null

- [ ] Step 1: Write failing date/parser tests

Cover ISO date, slash date, ROC date, missing fields, invalid date, and Premium remaining active without a Portal graduation date.

- [ ] Step 2: Run tests to verify failure

Run: npx vitest run backend/tests/unit/graduation.test.ts backend/tests/unit/portal-identity.test.ts
Expected: FAIL because the parser and effective membership helper are absent.

- [ ] Step 3: Implement conservative Portal parser

Parse only supported date-shaped values from academy/faculty records; preserve existing selected records and return null for missing or ambiguous values. Do not block Portal login.

- [ ] Step 4: Persist compatibility metadata without applying a graduation cutoff

Write expectedGraduationAt during create/sync for compatibility, keep Premium active based on the Portal-authenticated account, and use effective membership for /me, reservation ranking and notification audience.

- [ ] Step 5: Run targeted membership tests

Run: npx vitest run backend/tests/unit/graduation.test.ts backend/tests/unit/portal-identity.test.ts backend/tests/unit/premium-code.test.ts backend/tests/unit/reservation-lifecycle.test.ts backend/tests/unit/notification.test.ts
Expected: PASS.

---

### Task 3: Generalize PremiumCode into seven-day membership/access codes

Files:
- Modify: backend/prisma/schema.prisma
- Modify: backend/src/modules/membership/domain/premium-code.ts
- Modify: backend/src/modules/membership/application/membership-service.ts
- Modify: backend/src/modules/membership/infrastructure/prisma-membership-store.ts
- Modify: backend/src/app.ts
- Modify: backend/packages/api-contract/src/platform.ts
- Modify: backend/packages/api-contract/src/openapi.ts
- Modify: frontend/src/lib/api-client.ts
- Test: backend/tests/unit/premium-code.test.ts, backend/tests/integration/platform-routes.test.ts, frontend/tests/api-client.test.ts

Interfaces:
- type MembershipCodeGrant = PREMIUM_MEMBERSHIP | ADMIN_ROLE | SUPER_ADMIN_ROLE
- createCode(input: { createdById; grant; now? }): Promise<{ id; code; codePrefix; grant; expiresAt }>
- redeem(input: { userId; code }): Promise<{ role; membershipTier; membershipExpiresAt }>
- createAdminMembershipCode(input): Promise<MembershipCodeResponse>
- redeemMembershipCode(code): Promise<MeResponse>

- [ ] Step 1: Write failing code tests

Cover fixed createdAt + 7 days, expired code, replay, revoke, Premium grant without a graduation-date prerequisite, ADMIN grant, SUPER_ADMIN grant, and creator authorization.

- [ ] Step 2: Run targeted tests to verify failure

Run: npx vitest run backend/tests/unit/premium-code.test.ts backend/tests/integration/platform-routes.test.ts
Expected: FAIL because grant type and fixed expiry are not implemented.

- [ ] Step 3: Add grant type and migration-safe defaults

Add a Prisma enum and a default Premium grant to existing rows. Keep the hash, prefix, redemption and audit relationships; do not store plaintext.

- [ ] Step 4: Implement transactional redemption

Lock the code and target membership/user, reject non-UNUSED or expired codes, apply the grant, create the redemption and audit record, and return the effective account state.

- [ ] Step 5: Enforce generator permissions

Allow SUPER_ADMIN to generate all grants and ADMIN to generate only PREMIUM_MEMBERSHIP. Ignore client-provided expiry and always calculate seven days on the server.

- [ ] Step 6: Run backend/frontend contract tests

Run: npx vitest run backend/tests/unit/premium-code.test.ts backend/tests/integration/platform-routes.test.ts frontend/tests/api-client.test.ts && npm run typecheck
Expected: PASS.

---

### Task 4: Add cash accounting and atomic Token top-up

Files:
- Modify: backend/prisma/schema.prisma
- Create: backend/src/modules/accounting/domain/accounting.ts
- Create: backend/src/modules/accounting/application/accounting-service.ts
- Create: backend/src/modules/accounting/infrastructure/prisma-accounting-store.ts
- Modify: backend/src/modules/wallet/application/wallet-service.ts
- Modify: backend/src/modules/wallet/infrastructure/prisma-wallet-store.ts
- Modify: backend/src/app.ts
- Modify: backend/packages/api-contract/src/platform.ts
- Modify: backend/packages/api-contract/src/openapi.ts
- Modify: backend/src/server.ts
- Test: backend/tests/unit/accounting.test.ts, backend/tests/unit/wallet-ledger.test.ts, backend/tests/integration/platform-routes.test.ts

Interfaces:
- CashLedgerKind = TOKEN_TOPUP | TOKEN_REFUND | BALL_PURCHASE | COURT_RENTAL | OTHER_INCOME | OTHER_EXPENSE
- CashLedgerEntryView = { id; kind; direction; amount; userId; description; occurredAt; operatorAdminId }
- recordCashEntry(input: { kind; amount; userId?; description; occurredAt?; operatorAdminId; idempotencyKey }): Promise<CashLedgerEntryView>
- getCashSummary(input: { from; to }): Promise<{ income; expense; balance; entries }>
- topUp creates WalletTransaction and TOKEN_TOPUP CashLedgerEntry in one transaction.
- refundMany locks selected wallets, rejects insufficient balance, and creates a negative WalletTransaction plus TOKEN_REFUND CashLedgerEntry and AuditLog in one transaction; a batch failure rolls back all members.

- [ ] Step 1: Write failing accounting tests

Cover entry direction, positive integer validation, ball/court expense records without wallet mutation, cash Token top-up with wallet balance, duplicate idempotency key, and insufficient/invalid values.

- [ ] Step 2: Run targeted tests to verify failure

Run: npx vitest run backend/tests/unit/accounting.test.ts backend/tests/unit/wallet-ledger.test.ts
Expected: FAIL because accounting domain/store and ledger model do not exist.

- [ ] Step 3: Add Prisma cash ledger model and migration

Add typed kind/direction, optional member relation, operator relation, idempotency unique key and time indexes. Run npm --workspace backend run db:generate.

- [ ] Step 4: Implement accounting service/store

Use domain validation for allowed cash kinds and a Prisma transaction for persistence and AuditLog. Keep expense entries independent from member Wallet.

- [ ] Step 5: Integrate Token top-up

Inside the existing wallet transaction, lock the target wallet, create the WalletTransaction and cash ledger entry, and return the same WalletView for retry.

- [ ] Step 6: Add API contracts/routes

Add Admin accounting create/list/summary endpoints, CSRF and Admin checks, Idempotency-Key validation, and response schemas.

- [ ] Step 7: Run targeted backend tests

Run: npx vitest run backend/tests/unit/accounting.test.ts backend/tests/unit/wallet-ledger.test.ts backend/tests/integration/platform-routes.test.ts && npm run typecheck
Expected: PASS.

---

### Task 5: Extend Admin dashboard with sessions, announcements and team-fee summary

Files:
- Modify: backend/src/modules/admin/application/admin-service.ts
- Modify: backend/src/modules/admin/infrastructure/prisma-admin-store.ts
- Modify: backend/src/app.ts
- Modify: backend/packages/api-contract/src/platform.ts
- Modify: backend/packages/api-contract/src/openapi.ts
- Modify: frontend/src/lib/api-client.ts
- Modify: frontend/src/pages/AdminDashboardPage.tsx
- Modify: frontend/src/styles.css
- Test: backend/tests/unit/prisma-admin-store.test.ts, frontend/tests/api-client.test.ts

Interfaces:
- AdminDashboardView.accounting = { income; expense; balance; recentEntries }
- AdminDashboardView.recentSessions = CourtSessionView[]
- AdminDashboardView.recentCompetitions = CompetitionView[]

- [ ] Step 1: Write failing dashboard tests

Cover future OPEN sessions only, recent published announcements, current-month cash totals and recent entries, and no pending-outbox card in rendered UI.

- [ ] Step 2: Implement Prisma dashboard queries

Use one consistent now, exclude past sessions, aggregate only cash ledger entries in the current calendar month, and limit recent records.

- [ ] Step 3: Extend contract and client

Update Zod/OpenAPI and getAdminDashboard parsing without exposing raw Portal data.

- [ ] Step 4: Build mobile-friendly dashboard sections

Render recent sessions, announcements and team-fee summary in stacked cards; retain the existing four core metrics and hide pending outbox from the page.

- [ ] Step 5: Run targeted tests

Run: npx vitest run backend/tests/unit/prisma-admin-store.test.ts frontend/tests/api-client.test.ts && npm run typecheck
Expected: PASS.

---

### Task 6: Add Admin QR scanner page and client

Files:
- Modify: frontend/package.json
- Modify: package-lock.json
- Create: frontend/src/pages/CheckInPage.tsx
- Modify: frontend/src/lib/api-client.ts
- Modify: frontend/src/App.tsx
- Modify: frontend/src/components/AppShell.tsx
- Modify: frontend/src/styles.css
- Modify: backend/packages/api-contract/src/openapi.ts
- Test: frontend/tests/check-in.test.ts, route smoke test

Interfaces:
- checkInByQr(input: { qrToken; reservationIds? }, idempotencyKey): Promise<CheckInResponse>
- CheckInPage starts/stops camera scanner and falls back to a manual token input.

- [ ] Step 1: Write failing client/component tests

Cover request headers, idempotency key, successful TOKEN/CASH response, camera unavailable message, manual submit and Admin-only route.

- [ ] Step 2: Add camera dependency

Install @zxing/browser in frontend and keep the scanner client-only with cleanup on unmount.

- [ ] Step 3: Implement QR page

Use camera permission flow, make the 「準備掃描會員 QR」區塊直接啟動相機, show scanning state, prevent duplicate submissions while pending, stop/reset after result, and provide manual fallback.

- [ ] Step 4: Add route and backend contract

Protect /admin/scan with the existing AdminOnlyLayout and add API schema documentation for the existing check-in endpoint.

- [ ] Step 5: Run targeted tests and typecheck

Run: npx vitest run frontend/tests/check-in.test.ts && npm run typecheck
Expected: PASS.

---

### Task 7: Implement role-aware mobile navigation and member/admin forms

Files:
- Modify: frontend/src/components/AppShell.tsx
- Modify: frontend/src/App.tsx
- Modify: frontend/src/pages/ProfilePage.tsx
- Modify: frontend/src/pages/AdminOperationsPage.tsx
- Modify: frontend/src/lib/api-client.ts
- Modify: frontend/src/styles.css
- Create: frontend/src/lib/membership-codes.ts
- Test: frontend/tests/mobile-navigation.test.tsx, frontend/tests/membership-codes.test.ts

Interfaces:
- memberMobileNavigation = [/, /reservations, /wallet, /profile]
- adminMobileNavigation = [/admin, /admin/operations, /admin/scan, /profile]
- formatCodeExpiry(expiresAt): string
- createAdminMembershipCode(grant): Promise<MembershipCodeResponse>

- [ ] Step 1: Write failing UI tests

Cover no competition item in member mobile bar, exact Admin four-item bar, visible member code input, role-filtered code grant options, seven-day expiry display, and 44px form controls at narrow viewport.

- [ ] Step 2: Split desktop and mobile navigation

Keep desktop competition access and notification bell; use a separate mobile array selected by effective Admin role. Add scan route label and wallet SVG.

- [ ] Step 3: Add member code redemption UI

Put an 入會碼 input and submit state under Profile membership section. On success invalidate me and membership queries; show the Portal-based membership status.

- [ ] Step 4: Add Admin code generator

Add a card in Admin Operations. Display grant choices according to current role, show generated plaintext only in the success state, show seven-day expiration, and provide copy affordance without storing it in localStorage.

- [ ] Step 5: Add cash accounting form

Add a Management Accounting card in the existing Admin Operations page with Token cash top-up, ball purchase, court rental and other income/expense fields. Use target member only for Token top-up; generate idempotency keys client-side.

- [ ] Step 6: Improve mobile UI

Use single-column layout below 640px, sticky/fixed bar-safe padding, full-width primary actions, readable error/success states, camera viewport sizing and no horizontal overflow.

### 本輪已完成的後續切片

- 場次表單改為日期／整點時間；每面場地固定 8 人，預設 2 面場地會建立 16 人容量，不再輸入會員容量或場地費用。
- 場次價格固定為 Admin 免費、Premium 每小時 NT$30、一般會員每小時 NT$60，並在預約時保存費用快照。
- 新增場次成功後會 refetch 場次與管理總覽；管理總覽的近期場次與開放數量使用相同的 OPEN／未開始條件。
- 通知頁支援全部已讀、全部刪除與單筆刪除；網站品牌使用 `frontend/public/badmin.png`。

- [ ] Step 7: Run frontend tests

Run: npx vitest run frontend/tests/mobile-navigation.test.tsx frontend/tests/membership-codes.test.ts frontend/tests/api-client.test.ts && npm run typecheck
Expected: PASS.

---

### Task 8: Update bootstrap/process documentation and run full verification

Files:
- Modify: backend/scripts/smoke-db.ts
- Modify: process.md
- Modify: doc/PORTAL_LOGIN_DEVELOPMENT.md
- Modify: README.md
- Test: all repository tests and Playwright mobile smoke

- [ ] Step 1: Update smoke fixtures

Use SUPER_ADMIN where the fixture represents an elevated operator and exercise cash Token top-up plus an expense entry; clean all generated rows in finally.

- [ ] Step 2: Update operating documentation

Document the role matrix, seven-day code expiry, Portal-based Premium boundary, cash accounting semantics, Admin mobile routes, QR fallback, and commands to migrate/test.

- [ ] Step 3: Run the full test suite

Run: npm test
Expected: all Vitest files and tests pass.

- [ ] Step 4: Run static verification

Run: npm run typecheck && npm run build && git diff --check
Expected: zero type/build/diff errors. Note any pre-existing formatting warnings separately.

- [ ] Step 5: Run mobile browser smoke

Start API and Vite locally, use a mocked authenticated Admin only for UI smoke, verify 390px layout, Admin four-item bar, no competition bottom item, operation forms, scanner fallback and Profile code input. Do not claim this replaces real Portal OAuth or real camera permission testing.

- [ ] Step 6: Keep the same branch uncommitted

Report changed files and verification results; do not stage, commit, push or deploy.
