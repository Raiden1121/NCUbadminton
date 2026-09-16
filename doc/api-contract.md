# API contract

可執行中的 API 會公開 [OpenAPI JSON](/api/v1/openapi.json)；source of truth 是 `backend/packages/api-contract/src` 的 Zod schema 與 `backend/packages/api-contract/src/openapi.ts`。所有錯誤都使用：

```json
{
  "error": {
    "code": "AUTH_STATE_INVALID",
    "message": "登入狀態已失效，請重新登入。",
    "details": {},
    "requestId": "..."
  }
}
```

## Public / Auth

| Method | Path | Auth | CSRF | Result |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/healthz` | public | no | `{ status: "ok" }` |
| GET | `/api/v1/openapi.json` | public | no | OpenAPI document |
| GET | `/api/v1/auth/portal` | public | no | 302 to NCU Portal |
| GET | `/api/v1/auth/portal/callback` | state cookie | no | 302 + session cookies |
| POST | `/api/v1/auth/logout` | session | yes | 204 |
| GET | `/api/v1/me` | session | no | user + membership + Portal profile |

## Member services

| Method | Path | Auth | CSRF | Result |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/membership` | session | no | membership tier / expiry |
| POST | `/api/v1/membership/premium-codes/redeem` | session | yes | updated membership |
| GET | `/api/v1/court-sessions` | session | no | open sessions |
| GET | `/api/v1/me/reservations` | session | no | own reservations |
| POST | `/api/v1/court-sessions/:id/reservations` | session | yes | rank + status + one-time QR |
| DELETE | `/api/v1/reservations/:reservationId` | owner session | yes | cancelled reservation |
| POST | `/api/v1/admin/court-sessions/:id/participation` | Admin session | yes | admin occupies one participation slot |
| DELETE | `/api/v1/admin/court-sessions/:id/participation` | Admin session | yes | admin participation cancelled |
| GET | `/api/v1/wallet` | session | no | balance + immutable ledger page |
| GET | `/api/v1/notifications` | session | no | in-app notifications |
| POST | `/api/v1/notifications/read-all` | session | yes | mark all current-user notifications read |
| POST | `/api/v1/notifications/:notificationId/read` | session | yes | 204 |
| DELETE | `/api/v1/notifications/:notificationId` | session | yes | delete one current-user notification |
| DELETE | `/api/v1/notifications` | session | yes | delete all current-user notifications |
| GET | `/api/v1/competitions` | public | no | published competitions |
| POST | `/api/v1/me/avatar/upload-url` | session | yes | short-lived signed upload URL |

## Admin services

Every write requires a valid Admin session, trusted Origin, CSRF token and (for financial/check-in writes) an `Idempotency-Key`.

| Method | Path | Result |
| --- | --- | --- |
| POST | `/api/v1/admin/users/:userId/role` | role update + audit |
| POST | `/api/v1/admin/premium-codes` | raw code shown once + audit |
| POST | `/api/v1/admin/premium-codes/batch` | 1–50 raw codes shown once + audit |
| POST | `/api/v1/admin/premium-codes/:codeId/revoke` | revoke unused code |
| POST | `/api/v1/admin/court-sessions` | create session |
| PATCH | `/api/v1/admin/court-sessions/:id` | edit a future unlocked session |
| POST | `/api/v1/admin/court-sessions/:id/lock` | freeze ranking |
| PATCH | `/api/v1/admin/court-sessions/:id/capacity` | frozen-order capacity change |
| POST | `/api/v1/admin/court-sessions/:id/cancel` | cancel session + outbox job |
| POST | `/api/v1/admin/check-ins` | partial QR check-in + payment |
| POST | `/api/v1/admin/wallets/:userId/topup` | cash top-up + immutable ledger |
| GET | `/api/v1/admin/accounting/summary` | current/ranged cash income, expense and balance |
| GET | `/api/v1/admin/accounting/entries` | current/ranged cash ledger entries |
| POST | `/api/v1/admin/accounting/entries` | record Token top-up, ball purchase, court rental or other cash entry |
| POST | `/api/v1/admin/accounting/entries/:entryId/void` | void a cash entry and reverse Token top-up when applicable |
| POST | `/api/v1/admin/accounting/entries/:entryId/correct` | void original and create an audited replacement entry |
| POST | `/api/v1/admin/notifications` | audience notification + outbox |
| POST | `/api/v1/admin/competitions` | create/publish competition |
| PATCH | `/api/v1/admin/competitions/:competitionId` | edit a future competition |
| POST | `/api/v1/admin/competitions/:competitionId/archive` | archive competition |
| POST | `/api/v1/admin/competitions/:competitionId/attachment-upload-url` | signed upload URL |
| GET | `/api/v1/admin/dashboard` | aggregate operational counts |
| GET | `/api/v1/admin/dashboard/details?section=...` | users, sessions, reservations or active penalties |
| GET | `/api/v1/admin/court-sessions/:id/details` | reservations, payments, check-ins and session audit |
| GET | `/api/v1/admin/users/:userId/activity` | member reservations, payments, wallet and audit activity |
| GET | `/api/v1/admin/audit-logs` | filtered admin audit records |

`/api/v1/me` 與 `/api/v1/membership` 的 membership 會包含可為 null 的 `expectedGraduationAt`。Premium 的有效資格取資料庫資格到期日與 Portal 預計畢業日較早者；畢業後回到 `NORMAL`。

場次建立只接受開始／結束時間與場地數，且時間必須是整點。每面場地固定 8 人；例如建立 2 面場地時，API 回傳容量為 16 人。預約費用依建立場次時的固定規則計算並寫入 reservation snapshot：Admin 免費、Premium 每小時 NT$30、一般會員每小時 NT$60。場次 response 會回傳 `pricing.normalHourlyFee` 與 `pricing.premiumHourlyFee`，不接受前端自行設定容量或場地費用。

現金記帳規則：`TOKEN_TOPUP` 是會員交現金給 Admin 後增加 Token，並在同一 transaction 寫入錢包 ledger 與現金收入；`BALL_PURCHASE`、`COURT_RENTAL`、`OTHER_EXPENSE` 只寫現金支出，不改會員 Token。財務與報到寫入使用 `Idempotency-Key` 防止重試重複入帳。

## Internal jobs

These endpoints are not browser APIs. They require `Authorization: Bearer <INTERNAL_JOB_TOKEN>`; production calls additionally come from the configured Cloud Scheduler or Cloud Tasks OIDC service account.

| Method | Path | Result |
| --- | --- | --- |
| POST | `/internal/jobs/no-show` | scans eligible reservations and creates idempotent violations/penalties |
| POST | `/internal/jobs/email` | claims and delivers pending important-notification emails |
| POST | `/internal/jobs/cleanup` | archives ended sessions and competitions while retaining history |

Important in-app notifications create a `NotificationDelivery` row. Rows without a usable email are marked `SKIPPED_NO_EMAIL`; Gmail SMTP failures retry with an expiring processing lease and exponential backoff. Normal notifications stay in-app and do not enqueue email.
