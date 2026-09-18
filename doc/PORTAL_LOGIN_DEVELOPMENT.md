# NCU Portal 登入開發指南

本平台使用中央大學 NCU Portal OAuth 2.0 Authorization Code。Portal 密碼只在 NCU Portal 輸入；本平台只在後端短暫交換 access token，並以資料庫 opaque session 維持登入。

官方參考：[NCU Portal 介接說明](https://portal.ncu.edu.tw/about/howto)、[官方 OAuth 文件與範例](https://github.com/ncucc/portal4g-doc)。

## Portal Client 設定

建立 local development client 時，填入以下值：

```text
Single Sign-On URL
http://localhost:3000/api/v1/auth/portal

Return To Address
http://localhost:3000/api/v1/auth/portal/callback

Scopes
identifier chinese-name student-id academy-records faculty-records email
```

Redirect URI 必須逐字相同，包含 `http`、host、port 與完整 path。`http://localhost:5173/` 是 React 首頁，不是 OAuth callback；Portal callback 必須先回後端，後端完成 token exchange 後才 redirect 回前端。

若 Portal Client 管理頁只接受可直接顯示登入畫面的 SSO URL，才使用前端的 `/login` 作為入口；本專案的標準設定仍以後端 `/api/v1/auth/portal` 為準，因為 state、code exchange 與 secret 都必須留在 server。

## 本機設定

```bash
cp .env.example .env
npm install
docker compose up -d
```

預設 PostgreSQL host port 是 `5434`。若本機已有其他容器占用該 port，可只在 `.env` 改成未使用的 port，例如 `55432`，並同步修改 `DATABASE_URL`：

```env
BADMINTON_DB_PORT=55432
DATABASE_URL=postgresql://badminton:badminton@localhost:55432/badminton?schema=public
```

`.env` 放在 repository root；workspace 的 Prisma、API 與 job scripts 會自動讀取這個檔案，不需要建立第二份 `backend/.env`。修改後再執行：

```bash
docker compose up -d
npm --workspace backend run db:deploy
```

將 Portal Client Secret 放在後端環境，不要加 `VITE_` 前綴：

```env
PORTAL_CLIENT_ID=由 Portal 提供
PORTAL_CLIENT_SECRET=由 Portal 提供
PORTAL_REDIRECT_URI=http://localhost:3000/api/v1/auth/portal/callback
PORTAL_SCOPES=identifier chinese-name student-id academy-records faculty-records email
SESSION_TOKEN_PEPPER=至少 16 字元的隨機值，建議 64 個十六進位字元
QR_TOKEN_PEPPER=與 session 不同的至少 16 字元隨機值，建議 64 個十六進位字元
PREMIUM_CODE_PEPPER=與其他 secret 不同的至少 16 字元隨機值，建議 64 個十六進位字元
```

套用 migration 並啟動服務：

```bash
npm --workspace backend run db:deploy
npm run dev:api
npm run dev:web
```

開啟 <http://localhost:5173/login>，按「使用 NCU Portal 登入」。

## 登入資料流

1. `GET /api/v1/auth/portal` 產生一次性 state，server 只儲存 state hash，並設定短效 HttpOnly state cookie。
2. 後端 redirect 到 NCU Portal authorization endpoint。
3. Portal 回到 `/api/v1/auth/portal/callback?code=...&state=...`。
4. 後端以 Basic Auth 呼叫 token endpoint，再以 Bearer access token 呼叫 user info endpoint。
5. 只擷取 `id`、`identifier`、`chineseName`、`studentId`、`academyRecords`、`facultyRecords`、`email`；選填資料缺少時保存 `null`。完整 raw Portal payload、access token、secret 不落庫也不寫入 log。
6. 若 `academy-records`／`faculty-records` 含有可辨識畢業日期，可同步 `expectedGraduationAt` 作為相容性資料；支援 ISO、斜線與民國年日期。缺少或互相矛盾時保存 `null`，不阻止登入，也不以該欄位限制 Premium。
7. `/api/v1/me` 與 Admin 會員明細會從已保存的 Portal records 整理 `department`／`grade`；無法辨識時回傳 `null`，不新增另一份個人資料欄位，也不保存未列入白名單的 raw payload。
8. 依 `(provider, portalId)` upsert `users`、`portal_identities`、`memberships` 與 wallet。首次登入建立 `MEMBER + NORMAL`，既有帳號保留原角色與會員級別，只同步 Portal 欄位。
9. 建立最長 24 小時的 opaque session，資料庫只保存 token hash 與 CSRF token hash，瀏覽器收到 HttpOnly session cookie 與可讀 CSRF cookie。
10. callback redirect 回 `FRONTEND_URL/`；React 以 `GET /api/v1/me` 取得目前會員，不讀 localStorage JWT。

## Session 與 unsafe request

- session cookie：HttpOnly、production Secure、SameSite=Lax、path `/`，不設定 Domain，因此是 host-only。
- session token 不放 localStorage、Authorization header 或 query string。
- `POST`、`PATCH`、`DELETE` 除了 trusted `Origin` 外，還要送 `X-CSRF-Token`，其值必須等於 CSRF cookie；production 另以資料庫 hash 綁定該 session。session 與 CSRF cookie 的最長壽命都是 24 小時。
- `POST /api/v1/auth/logout` 會撤銷 session；過期或撤銷 session 對 `/api/v1/me` 回傳統一的 `AUTH_REQUIRED`。
- API 錯誤格式固定為 `{ error: { code, message, details, requestId } }`；`details` 沒有內容時也是 `{}`。

## 首切片 API

| Method | Path | 說明 |
| --- | --- | --- |
| GET | `/api/v1/healthz` | health probe |
| GET | `/api/v1/openapi.json` | OpenAPI contract |
| GET | `/api/v1/auth/portal` | 開始 Portal login |
| GET | `/api/v1/auth/portal/callback` | 完成 callback、建立 session |
| POST | `/api/v1/auth/logout` | CSRF protected、撤銷 session |
| GET | `/api/v1/me` | 目前登入會員 |
| GET | `/api/v1/membership` | 會員資格 |
| POST | `/api/v1/membership/premium-codes/redeem` | 一次性入會碼兌換（Premium／Admin／Super Admin） |

入會碼不是 Portal 密碼。Admin 在管理操作產生入會碼時，伺服器只保存 hash；明碼只在產生成功的回應中顯示。每組入會碼建立後固定 7 天有效且只能兌換一次。`SUPER_ADMIN` 可產生 Premium、ADMIN、SUPER_ADMIN 三種入會碼；`ADMIN` 只能產生 Premium 入會碼。

Premium 入會碼兌換後，資格有效期限不超過 Portal 提供的大學／碩士預計畢業日；已畢業或沒有可辨識畢業日期時，前者回到一般會員，後者拒絕啟用 Premium 但仍允許 Portal 登入。

其他 domain API 列在 [api-contract.md](api-contract.md)。

重要通知的 Gmail SMTP 設定與實際寄信測試請看 [EMAIL_SMTP_DEVELOPMENT.md](EMAIL_SMTP_DEVELOPMENT.md)。

## 測試與 smoke check

```bash
npm test
npm run typecheck
npm run build

curl -i http://localhost:3000/api/v1/healthz
curl -i http://localhost:3000/api/v1/me
```

尚未設定 Portal Client 時，`/api/v1/auth/portal` 會以 `PORTAL_CONFIG_MISSING` 回應；這不是 OAuth provider failure。設定 local client 後，再用真實瀏覽器完成一次 redirect、callback、`/api/v1/me`、logout 流程。不要在 issue、log 或截圖中分享 callback query、Client Secret、session cookie 或 access token。

一次性 bootstrap SUPER_ADMIN：

```bash
BOOTSTRAP_ADMIN_IDENTIFIER=your-portal-identifier \
DATABASE_URL=postgresql://badminton:badminton@localhost:5434/badminton?schema=public \
npm --workspace backend run admin:bootstrap
```

bootstrap 只接受已完成至少一次 Portal 登入的 local identity；使用後移除 bootstrap 環境變數。後續管理員角色調整只能由既有 `SUPER_ADMIN` 執行，並寫入 `audit_logs`。
