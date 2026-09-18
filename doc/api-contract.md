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
| GET | `/api/v1/me/reservations` | session | no | own reservations with payment preference and owner-only QR |
| POST | `/api/v1/court-sessions/:id/reservations` | session | yes | accepts `paymentPreference` and returns rank + status + QR |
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

## Admin services

Every write requires a valid Admin session, trusted Origin, CSRF token and (for financial/check-in writes) an `Idempotency-Key`.

| Method | Path | Result |
| --- | --- | --- |
| POST | `/api/v1/admin/users/:userId/role` | role update + audit |
| GET | `/api/v1/admin/premium-codes` | all membership codes, with encrypted-display code when available |
| POST | `/api/v1/admin/premium-codes` | create one code and return its raw value + audit |
| POST | `/api/v1/admin/premium-codes/batch` | create 1–50 codes and return raw values + audit; optional `recipientUserIds` creates one code per designated normal member |
| POST | `/api/v1/admin/premium-codes/:codeId/revoke` | revoke unused code |
| DELETE | `/api/v1/admin/premium-codes/:codeId` | permanently delete an unused/revoked code |
| POST | `/api/v1/admin/court-sessions` | create one or more consecutive one-hour sessions; returns a session array |
| PATCH | `/api/v1/admin/court-sessions/:id` | edit a future unlocked session |
| POST | `/api/v1/admin/court-sessions/:id/lock` | freeze ranking |
| PATCH | `/api/v1/admin/court-sessions/:id/capacity` | frozen-order capacity change |
| POST | `/api/v1/admin/court-sessions/:id/cancel` | cancel session + outbox job |
| POST | `/api/v1/admin/check-ins` | partial QR check-in + payment |
| POST | `/api/v1/admin/wallets/:userId/topup` | cash top-up + immutable ledger |
| POST | `/api/v1/admin/wallets/topup` | atomic same-amount cash Token top-up for 1–100 members + one ledger entry per member |
| GET | `/api/v1/admin/wallets/:userId` | current Token balance for an admin-selected member |
| POST | `/api/v1/admin/wallets/refund` | atomic same-amount Token refund for 1–100 members + cash expense + audit per member |
| GET | `/api/v1/admin/accounting/summary` | ranged cash income, expense and balance; omitted range means all time |
| GET | `/api/v1/admin/accounting/entries` | ranged cash ledger entries; omitted range means all time |
| POST | `/api/v1/admin/accounting/entries` | record ball purchase, court rental or other cash entry |
| POST | `/api/v1/admin/accounting/entries/:entryId/void` | void a cash entry and reverse Token top-up/refund when applicable |
| POST | `/api/v1/admin/accounting/entries/:entryId/correct` | void original and create an audited replacement entry |
| POST | `/api/v1/admin/notifications` | audience notification + outbox; `INDIVIDUAL` 可透過 `individualUserIds` 一次指定多位會員 |
| POST | `/api/v1/admin/competitions` | create/publish competition |
| PATCH | `/api/v1/admin/competitions/:competitionId` | edit a future competition |
| POST | `/api/v1/admin/competitions/:competitionId/archive` | archive competition |
| POST | `/api/v1/admin/competitions/:competitionId/attachment-upload-url` | signed upload URL |
| GET | `/api/v1/admin/dashboard` | aggregate operational counts |
| GET | `/api/v1/admin/dashboard/details?section=...` | users, sessions, reservations or active penalties |
| GET | `/api/v1/admin/court-sessions/:id/details` | reservations, payments, check-ins and session audit |
| GET | `/api/v1/admin/users/:userId/activity` | member reservations, payments, wallet and audit activity |
| GET | `/api/v1/admin/audit-logs` | filtered admin audit records |

`/api/v1/me` 與 `/api/v1/membership` 的 membership 會包含可為 null 的 `expectedGraduationAt`，但它只保留 Portal 同步資料，不作為 Premium 的有效性判定。Premium 不設定平台端畢業到期日；Portal 帳號仍可登入期間有效，Portal 帳號移除後無法建立新的平台 session。

`/api/v1/me.portal` 與 Admin 的 `AdminUser` 都會回傳可為 null 的 `department`、`grade`；兩者由已保存的 Portal academy／faculty records 整理，無法辨識時保留 null。

場次建立只接受開始／結束時間與場地數，且時間必須是整點。每面場地固定 8 人；例如建立 2 面場地時，每個一小時場次容量為 16 人。若建立跨兩小時以上的區間，後端會在同一個 transaction 自動切成連續的一小時 `CourtSession`，`POST /api/v1/admin/court-sessions` 回傳場次陣列；每個時段可獨立預約與計費。預約費用依建立場次時的固定規則計算並寫入 reservation snapshot：Admin 免費、Premium 每小時 NT$30、一般會員每小時 NT$60。場次 response 會回傳 `pricing.normalHourlyFee` 與 `pricing.premiumHourlyFee`，不接受前端自行設定容量或場地費用。

預約請求 body 為 `{ "paymentPreference": "TOKEN" | "CASH" }`。預約當下只保存付款偏好，不立即扣 Token 或建立現金帳；Admin 掃描會員 QR 報到時才依偏好付款，Token 餘額不足則整筆改收現金。`GET /api/v1/me/reservations` 只對登入會員自己的預約返回 opaque `qrToken`，公開場次與管理員明細不返回 QR 明碼。

現金記帳規則：`TOKEN_TOPUP` 是會員交現金給 Admin 後增加 Token，並在同一 transaction 寫入錢包 ledger 與現金收入；`TOKEN_REFUND` 是 Admin 退現金給會員後扣除 Token，並在同一 transaction 寫入錢包 ledger 與現金支出；`BALL_PURCHASE`、`COURT_RENTAL`、`OTHER_EXPENSE` 只寫現金支出，`OTHER_INCOME` 只寫現金收入，不改會員 Token。財務與報到寫入使用 `Idempotency-Key` 防止重試重複入帳。Token 加值與退款的現金帳不可用一般記帳表單手動建立，避免錢包與現金帳不一致；作廢時會以反向 WalletTransaction 同步回復原本的 Token 變動。

管理操作的「會員 Token 加值」可一次選取多位會員；輸入數量是每位會員的加值數量，整批操作以同一 transaction 完成，任何一位失敗時全部回滾。每位會員各有一筆 WalletTransaction、現金收入 `TOKEN_TOPUP` 與稽核紀錄。相同區塊的「會員 Token 退款」也可多選會員，送出前查詢每人的餘額；每人扣除相同數量，任何一位餘額不足時整批回滾，並建立負向 WalletTransaction、現金支出 `TOKEN_REFUND` 與稽核紀錄。會員選擇器可用姓名、學號、Portal Identifier 或 Email 搜尋；Token 加值／退款只允許 `MEMBER`，管理員帳號即使搜尋得到也不會列為可操作對象。入會碼建立後 7 天內可兌換；清單支援未兌換／已撤銷代碼的永久刪除，已兌換代碼需保留以維護兌換、會員資格與稽核關聯。

高級會員入會碼可以指定一般會員：`recipientUserIds` 的數量必須等於 `count`，每個 ID 必須不同且目前仍是一般會員。指定代碼只能由該會員兌換；有 Portal Email 的會員會建立 `PENDING` delivery，代表「已寫入寄信佇列、尚未由 Gmail worker 寄出」，執行 `/internal/jobs/email` 或 `npm --workspace backend run job:email` 後才會進入 `SENT`／重試狀態。沒有 Email 的會員會回傳 `SKIPPED_NO_EMAIL`，管理員可從本次結果複製或手動分享。代碼後端只保存 hash 與加密顯示副本，明碼只在管理員可見的必要回應／寄信記憶體中短暫使用，不寫入通知內容、稽核或 log。

管理員發布 `INDIVIDUAL` 通知時可使用 `individualUserIds` 一次指定多位會員；重要通知仍依每位會員是否有 Portal Email 分別建立寄信 delivery，沒有 Email 的會員仍會收到站內通知。

管理總覽的「隊費與現金」固定顯示所有期間；「最近記帳」可切換最近 7 天、最近 1 個月、最近 1 年與所有期間。比賽公告的輸入與前台呈現都只使用日期，伺服器以該日期當地日終作為隱藏到期邊界。

## Internal jobs

These endpoints are not browser APIs and are registered only by the `SERVICE_MODE=jobs` Cloud Run service. The public API service returns 404 for them. They require `X-Internal-Job-Token: <INTERNAL_JOB_TOKEN>`. In production, Cloud Scheduler also sends its OIDC token in `Authorization`, while the internal-only jobs service and Cloud Run IAM restrict the caller to the scheduler service account.

| Method | Path | Result |
| --- | --- | --- |
| POST | `/internal/jobs/no-show` | scans eligible reservations and creates idempotent violations/penalties |
| POST | `/internal/jobs/email` | claims and delivers pending important-notification emails |
| POST | `/internal/jobs/cleanup` | archives ended sessions and competitions while retaining history |

Important in-app notifications create a `NotificationDelivery` row. Rows without a usable email are marked `SKIPPED_NO_EMAIL`; Gmail SMTP failures retry with an expiring processing lease and exponential backoff. Normal notifications stay in-app and do not enqueue email. Targeted membership-code deliveries use the same worker, but the worker decrypts the code only in memory when composing the email.
