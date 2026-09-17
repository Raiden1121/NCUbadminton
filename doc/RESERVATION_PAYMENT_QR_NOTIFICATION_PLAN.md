# 預約付款、QR 報到與候補通知 Implementation Plan

**Goal:** 實作預約付款偏好、會員 QR 報到、正確的候補狀態通知、通知返回按鈕與可預約場次內部滾動。

**Architecture:** 保留既有 opaque QR hash 驗證與 Admin check-in transaction；新增加密 QR token 供本人預約頁取回，並在 BookingGroup 保存付款偏好。預約建立只保存偏好，check-in transaction 才決定實際付款並沿用現有冪等鎖。

**Tech Stack:** Fastify、Prisma、PostgreSQL、Zod、React、TypeScript、React Query、Vitest、Lucide React。

**Spec:** `doc/RESERVATION_PAYMENT_QR_NOTIFICATION_DESIGN.md`

## Global Constraints

- 不將 QR token、Session token 或付款敏感資料寫入 log。
- `Payment.method` 代表報到時實際付款結果；`BookingGroup.paymentPreference` 代表會員預約時的選擇。
- Token 不足時整筆改用現金，不建立負餘額或部分扣款。
- 新預約不寄送狀態異動通知；只有既有 reservation 的狀態轉換才寄送。
- 保留既有每小時場次切分、Admin 免費、Premium NT$30／小時、一般會員 NT$60／小時規則。
- 不執行 `git add`、commit 或部署。

### Task 1: QR 加密欄位與付款偏好契約

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/20260917220000_booking_group_qr_and_payment_preference/migration.sql`
- Modify: `backend/src/modules/check-in/domain/qr.ts`
- Modify: `backend/packages/api-contract/src/platform.ts`
- Modify: `backend/packages/api-contract/src/openapi.ts`
- Test: `backend/tests/unit/qr.test.ts`
- Test: `backend/packages/api-contract/tests/openapi-contract.test.ts`

**Interfaces:**
- Produce `PaymentPreference = "TOKEN" | "CASH"` in the Prisma/API boundary.
- Produce `encryptQrToken(value, secret)` and `decryptQrToken(value, secret)` using AES-256-GCM.
- Extend reservation response with `paymentPreference` and optional `qrToken`.

- [x] Write failing unit tests for QR encrypt/decrypt round trip, wrong secret rejection, and payment preference schema acceptance.
- [x] Run `npm test -- backend/tests/unit/qr.test.ts --run` and confirm failure because the helpers/schema are missing.
- [x] Add the enum, nullable `qrTokenCiphertext`, helper functions, Zod schemas, and OpenAPI fields.
- [x] Add the Prisma migration that adds `paymentPreference` with default `TOKEN` and nullable `qrTokenCiphertext`.
- [x] Run the focused tests and `npm --workspace backend run db:generate` (using the repository's `node --import tsx/esm` fallback because sandboxed `tsx` IPC cannot bind).

### Task 2: Reservation creation/listing and QR display data

**Files:**
- Modify: `backend/src/app.ts`
- Modify: `backend/src/modules/reservations/application/reservation-service.ts`
- Modify: `backend/src/modules/reservations/infrastructure/prisma-reservation-store.ts`
- Modify: `frontend/src/lib/api-client.ts`
- Modify: `frontend/src/pages/ReservationsPage.tsx`
- Test: `backend/tests/integration/reservations.test.ts`
- Test: `frontend/tests/api-client.test.ts`

**Interfaces:**
- `POST /api/v1/court-sessions/:id/reservations` accepts `{ paymentPreference: "TOKEN" | "CASH" }`.
- `ReservationApplication.reserve` accepts `paymentPreference`.
- `ReservationView` contains the saved preference and the authenticated owner’s QR token.

- [x] Add a failing integration test that rejects a missing payment preference and returns the selected preference plus QR token on a successful reservation.
- [x] Add a listing contract test for owner QR and payment preference data.
- [x] Add `paymentPreference` validation to the route and pass it through the application/store interfaces.
- [x] On reservation creation, generate the opaque token, save its hash and encrypted copy, and persist the preference in the same transaction.
- [x] On listing, decrypt the owner’s token; for legacy rows without ciphertext, rotate and save a new token inside a transaction before returning it.
- [x] Extend the API client types and request body.
- [x] Add a reservation payment-choice modal and render a QR modal for the member’s own active reservation.
- [x] Add the `qrcode` and `@types/qrcode` frontend dependencies and render the opaque token into a data URL inside a dedicated QR modal component; never render member data into the QR payload.
- [x] Run focused backend/frontend tests and verify the QR is not rendered in public session data.

### Task 3: Check-in payment preference transaction

**Files:**
- Modify: `backend/src/modules/wallet/domain/payment.ts`
- Modify: `backend/src/modules/check-in/infrastructure/prisma-check-in-store.ts`
- Test: `backend/tests/unit/payment.test.ts`
- Test: `backend/tests/unit/check-in.test.ts`
- Test: `backend/tests/integration/reservations.test.ts`

**Interfaces:**
- `decideCheckInPayment` accepts `paymentPreference: "TOKEN" | "CASH"`.
- Existing check-in response continues returning actual `method`, `tokenAmount`, `cashAmount`, and `nextBalance`.

- [x] Add failing tests for forced CASH, preferred TOKEN with enough balance, and preferred TOKEN with insufficient balance.
- [x] Run focused payment/check-in tests and confirm failure.
- [x] Read `BookingGroup.paymentPreference` during the existing wallet/reservation locks.
- [x] Apply the preference to payment decision while retaining Admin exemption and idempotency behavior.
- [x] Run focused tests and confirm repeated check-in returns the original payment result without a second wallet transaction.

### Task 4: Correct ranking transition notifications

**Files:**
- Modify: `backend/src/modules/reservations/infrastructure/prisma-reservation-store.ts`
- Test: `backend/tests/unit/ranking.test.ts`
- Test: `backend/tests/integration/reservations.test.ts`

**Interfaces:**
- `recalculate` receives the set of reservations that existed before the current operation.
- Notification titles are `已成為候補` for CONFIRMED → WAITLISTED and `候補已遞補` for WAITLISTED → CONFIRMED.

- [x] Add failing tests for initial rank 1 with no notification, initial waitlist with no notification, confirmed-to-waitlist notification, and waitlist-to-confirmed notification.
- [x] Run focused tests and confirm the current initial-rank bug fails.
- [x] Skip transition notifications for newly inserted reservation rows.
- [x] Keep existing important in-app/email outbox creation for actual transitions.
- [x] Run all reservation/notification tests.

### Task 5: Notification navigation and responsive reservation list

**Files:**
- Modify: `frontend/src/pages/NotificationsPage.tsx`
- Modify: `frontend/src/pages/ReservationsPage.tsx`
- Modify: `frontend/src/styles.css`
- Test: `frontend/tests/navigation.test.ts`
- Test: `frontend/tests/admin-layout.test.ts`

**Interfaces:**
- Notification page exposes a keyboard-accessible return button with history fallback to `/`.
- `.sessions-panel` contains an internal scroll region with a bounded height at mobile and desktop breakpoints.

- [x] Add failing source/UI contract tests for the return action, payment choice labels, QR display action, and internal session scroll styles.
- [x] Run the focused frontend tests and confirm failure.
- [x] Add the return button using `useNavigate`, with `navigate(-1)` when history exists and `/` fallback otherwise.
- [x] Add fixed max-height and `overflow-y: auto` to the session list only; preserve page scrolling for the rest of the page.
- [x] Adjust reservation card layout for the payment modal and QR modal on mobile widths.
- [x] Run frontend tests and a Playwright smoke test at 390px and desktop width (mobile width completed; desktop page was not authenticated in the local smoke session).

### Task 6: Full verification

**Files:**
- No production file changes expected.
- Test: all existing test suites and local browser smoke flow.

- [x] Run `npm test -- --run` and require zero failures.
- [x] Run `npm run typecheck`.
- [x] Run `npm run build` and record the non-failing bundle-size warning.
- [x] Run `git diff --check`.
- [ ] Confirm the real local DB flow: reserve with TOKEN, reload and show QR, scan as Admin, verify payment method; repeat with CASH and insufficient TOKEN. This requires the local PostgreSQL credentials/migration to be fixed first.
