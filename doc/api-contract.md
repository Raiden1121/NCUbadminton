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
| POST | `/api/v1/notifications/:notificationId/read` | session | yes | 204 |
| GET | `/api/v1/competitions` | public | no | published competitions |
| POST | `/api/v1/me/avatar/upload-url` | session | yes | short-lived signed upload URL |

## Admin services

Every write requires a valid Admin session, trusted Origin, CSRF token and (for financial/check-in writes) an `Idempotency-Key`.

| Method | Path | Result |
| --- | --- | --- |
| POST | `/api/v1/admin/users/:userId/role` | role update + audit |
| POST | `/api/v1/admin/premium-codes` | raw code shown once + audit |
| POST | `/api/v1/admin/premium-codes/:codeId/revoke` | revoke unused code |
| POST | `/api/v1/admin/court-sessions` | create session |
| POST | `/api/v1/admin/court-sessions/:id/lock` | freeze ranking |
| PATCH | `/api/v1/admin/court-sessions/:id/capacity` | frozen-order capacity change |
| POST | `/api/v1/admin/court-sessions/:id/cancel` | cancel session + outbox job |
| POST | `/api/v1/admin/check-ins` | partial QR check-in + payment |
| POST | `/api/v1/admin/wallets/:userId/topup` | cash top-up + immutable ledger |
| POST | `/api/v1/admin/notifications` | audience notification + outbox |
| POST | `/api/v1/admin/competitions` | create/publish competition |
| POST | `/api/v1/admin/competitions/:competitionId/archive` | archive competition |
| POST | `/api/v1/admin/competitions/:competitionId/attachment-upload-url` | signed upload URL |
| GET | `/api/v1/admin/dashboard` | aggregate operational counts |

## Internal jobs

These endpoints are not browser APIs. They require `Authorization: Bearer <INTERNAL_JOB_TOKEN>`; production calls additionally come from the configured Cloud Scheduler or Cloud Tasks OIDC service account.

| Method | Path | Result |
| --- | --- | --- |
| POST | `/internal/jobs/no-show` | scans eligible reservations and creates idempotent violations/penalties |
| POST | `/internal/jobs/email` | claims and delivers pending important-notification emails |

Important in-app notifications create a `NotificationDelivery` row. Rows without a usable email are marked `SKIPPED_NO_EMAIL`; Gmail SMTP failures retry with an expiring processing lease and exponential backoff. Normal notifications stay in-app and do not enqueue email.
