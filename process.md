# NCU MIS 羽球會員平台本機執行流程

本文件說明如何在本機啟動 PostgreSQL、Backend API 與 Frontend Web App，並測試 Portal 登入、Admin bootstrap 與 Gmail SMTP。

所有指令都在專案根目錄 /Users/ray/Desktop/mis_badminton 執行。

## 一、第一次設定

確認 Node.js 版本至少為 20：

```bash
node --version
```

建立 root .env。如果 .env 已經存在，不要覆蓋目前設定：

```bash
cd /Users/ray/Desktop/mis_badminton
test -f .env || cp .env.example .env
nano .env
```

本機資料庫設定必須使用同一個 port。建議使用 55432，避免與其他 PostgreSQL 服務衝突：

```env
BADMINTON_DB_PORT=55432
DATABASE_URL=postgresql://badminton:badminton@localhost:55432/badminton?schema=public
```

Frontend 與 Backend 的本機設定：

```env
VITE_API_BASE_URL=http://localhost:3000
VITE_DEV_PORT=5173
PORT=3000
FRONTEND_URL=http://localhost:5173

# 第一次 Portal 登入建立帳號後，才填入並執行 bootstrap；完成後請清空這個欄位
BOOTSTRAP_ADMIN_IDENTIFIER=113403537
```

NCU Portal local OAuth 設定：

```env
PORTAL_CLIENT_ID=填入_NCU_Portal_Client_ID
PORTAL_CLIENT_SECRET=填入_NCU_Portal_Client_Secret
PORTAL_REDIRECT_URI=http://localhost:3000/api/v1/auth/portal/callback
PORTAL_SCOPES=identifier chinese-name student-id academy-records faculty-records email
```

Portal 後台的 local 設定必須完全對應：

```text
Single Sign-On URL
http://localhost:3000/api/v1/auth/portal

Return To Address
http://localhost:3000/api/v1/auth/portal/callback
```

Gmail SMTP 只在需要寄送重要通知 Email 時設定：

```env
GMAIL_SMTP_USER=你的Gmail帳號
GMAIL_SMTP_APP_PASSWORD=16位數AppPassword
GMAIL_SMTP_HOST=smtp.gmail.com
GMAIL_SMTP_PORT=465
EMAIL_FROM=你的Gmail帳號
```

GMAIL_SMTP_APP_PASSWORD 是 Gmail 的 App Password，不是 Gmail 登入密碼。不要將 .env 提交到 Git。

GCP 相關欄位在本機第一階段可以留白：

```env
GCP_PROJECT_ID=
GCP_REGION=asia-east1
GCS_BUCKET_NAME=
```

## 二、安裝套件與啟動資料庫

第一次執行或 package-lock.json 有變更時：

```bash
npm install
```

啟動 PostgreSQL：

```bash
docker compose up -d postgres
docker compose ps
```

確認 ncu-mis-badminton-postgres 狀態為 healthy 後，套用 Prisma migration：

```bash
npm --workspace backend run db:deploy
```

如果 Prisma 在目前 shell 因 `tsx` engine 權限出現 `EPERM` 或空白錯誤，可改用：

```bash
cd /Users/ray/Desktop/mis_badminton/backend
node --import tsx/esm scripts/run-prisma.ts generate
node --import tsx/esm scripts/run-prisma.ts migrate deploy
```

可執行資料庫完整 smoke test。此測試會建立暫時資料並在結束時清理：

```bash
npm --workspace backend run smoke:db
```

## 三、啟動 Backend API

開啟第一個 Terminal：

```bash
cd /Users/ray/Desktop/mis_badminton
npm run dev:api
```

Backend API 預設位址：

```text
http://localhost:3000
```

## 四、啟動 Frontend Web App

開啟第二個 Terminal：

```bash
cd /Users/ray/Desktop/mis_badminton
npm run dev:web
```

Frontend 預設位址：

```text
http://localhost:5173/login
```

## 五、基本健康檢查

開啟第三個 Terminal：

```bash
curl -i http://localhost:3000/api/v1/healthz
```

成功時會回傳 200 OK 與：

```json
{ "status": "ok" }
```

未登入時測試目前會員：

```bash
curl -i http://localhost:3000/api/v1/me
```

未登入回傳 401 Unauthorized 是正確行為。

## 六、Portal 登入測試

1. 開啟 http://localhost:5173/login。
2. 按下「使用 NCU Portal 登入」。
3. 在 NCU Portal 完成登入。
4. 確認 callback 回到會員平台首頁，而不是錯誤頁。
5. 開啟個人資料，確認中文姓名、學號與 Email；Portal Identifier 只供後端識別，不呈現在前端。
6. 使用瀏覽器重新整理後，確認 Session 仍然有效。

如果 Portal 選填欄位沒有資料，對應欄位會顯示「尚未提供」，不會阻止登入。

## 七、設定第一位 Admin

必須先使用 Portal 登入一次，讓該帳號建立在本機資料庫中。以 Portal Identifier 113403537 為例：

```bash
npm --workspace backend run admin:bootstrap -- 113403537
```

這個指令會把該 Portal Identifier 升級成 `SUPER_ADMIN`，不是一般 `ADMIN`。成功後登出並重新登入，再開啟：

```text
http://localhost:5173/admin
http://localhost:5173/admin/operations
```

`admin:bootstrap` 只允許在尚未存在 `SUPER_ADMIN` 時執行一次。後續角色授權必須由既有 `SUPER_ADMIN` 執行；一般 `ADMIN` 不能再授予管理員或最高管理員角色。

## 八、Admin 功能測試

使用 Admin 登入後，確認：

- 首頁顯示「ADMIN ACCESS」與對應的管理員／最高管理員角色，不顯示一般會員資格卡片。
- 手機底部導覽固定顯示「管理總覽、管理操作、掃描、個人資料」；不顯示「比賽公告」。
- 管理總覽的近期開放場次不會計算已經開始或過期的場次。
- 管理總覽不再顯示「待處理工作」卡片。
- 管理操作可以用日期與整點時間新增場次；預設建立 2 面場地，每面 8 人，因此容量為 16 人。容量由後端依場地數計算，不需輸入會員容量。
- 場次費用固定為：Admin 免費、Premium 每小時 NT$30、一般會員每小時 NT$60；預約時會保存當下費用。
- 新增場次成功後會重新整理場次與管理總覽，並回到管理總覽查看新場次。
- 管理操作可以新增比賽公告。
- 管理操作可以產生入會碼：`SUPER_ADMIN` 可產生 Premium、ADMIN、SUPER_ADMIN 三種；`ADMIN` 只能產生 Premium。
- 入會碼只保存雜湊，明碼只在產生成功當下顯示；建立後 7 天內可兌換，且每組只能兌換一次。
- Premium 入會碼會依 Portal 提供的預計畢業日啟用至畢業日；Portal 顯示已畢業後回到一般會員。缺少可辨識畢業日會拒絕 Premium 啟用，但不阻止 Portal 登入。
- 管理操作可以搜尋會員並以現金加入 Token；這會同時更新會員錢包與現金收入帳。
- 管理操作的「管理記帳」可以記錄買球、場租、其他收入與其他支出；這些項目只影響現金帳，不會增加會員 Token。
- 管理總覽會顯示近期場次、最新公告、本月現金收入／支出／結餘與最近記帳。
- 管理操作的「掃描」中，點擊「準備掃描會員 QR」卡片即可直接啟動手機相機；若瀏覽器不支援相機，可貼上 QR token 手動報到。
- 管理操作可以發布所有會員、Premium、一般會員或指定會員通知。
- 右上角鈴鐺會顯示未讀通知數量。
- 通知頁可使用「全部已讀」、「全部刪除」及單筆刪除；刪除只移除目前會員的收件紀錄。
- 個人資料中的「兌換入會碼」是會員碼輸入欄，不是 Portal 登入密碼；「登出帳號」會先顯示確認視窗。
- 網站登入頁、左上角品牌與 favicon 使用 `frontend/public/badmin.png`。

使用一般會員登入時，直接開啟 /admin 或 /admin/operations 應該被導回首頁；Backend API 也會回傳 403。

使用會員登入時，手機底部導覽只顯示「首頁、場地預約、錢包、個人資料」，不顯示比賽公告；社團通知從右上角鈴鐺查看。

## 九、Admin 查看稽核、付款與預約紀錄

Admin 登入後，在「管理總覽」點擊會員、近期開放場次、已確認預約或有效 Penalty 統計卡，即可開啟詳細明細。點擊單一場次的紀錄按鈕，會看到該場次的預約、付款、報到、管理員參與與稽核紀錄。

後端提供以下唯讀 API；都需要 Admin 的 HttpOnly session cookie，不能用一般會員帳號查詢：

```text
GET /api/v1/admin/dashboard/details?section=USERS
GET /api/v1/admin/dashboard/details?section=SESSIONS
GET /api/v1/admin/dashboard/details?section=RESERVATIONS
GET /api/v1/admin/dashboard/details?section=PENALTIES
GET /api/v1/admin/court-sessions/<SESSION_ID>/details
GET /api/v1/admin/users/<USER_ID>/activity
GET /api/v1/admin/audit-logs?entityType=CashLedgerEntry&limit=100
```

若要直接用 curl，先在瀏覽器 DevTools 取得目前登入的 session cookie，再替換 `<ADMIN_SESSION_COOKIE>`；不要把真實 cookie 寫進 Git 或貼到公開環境：

```bash
curl -i -H 'Cookie: ncu_mis_session=<ADMIN_SESSION_COOKIE>' \
  'http://localhost:3000/api/v1/admin/court-sessions/<SESSION_ID>/details'

curl -i -H 'Cookie: ncu_mis_session=<ADMIN_SESSION_COOKIE>' \
  'http://localhost:3000/api/v1/admin/audit-logs?limit=100'
```

付款與預約的關聯明細以場次 API 或會員 activity API 查看；現金帳的更正／作廢不會實體刪除，原紀錄、replacement 關聯與 AuditLog 都會保留。若要以資料庫工具檢視完整資料，可執行：

```bash
npm --workspace backend run db:studio
```

場次與比賽過期後由 cleanup job 每 10 分鐘自動處理；前台與管理摘要也會立即排除過期項目。若要在本機立即執行一次：

```bash
npm --workspace backend run job:cleanup
```

## 十、Gmail SMTP 測試

確認 .env 已填入 GMAIL_SMTP_USER、GMAIL_SMTP_APP_PASSWORD 與 EMAIL_FROM 後，執行：

```bash
npm --workspace backend run email:verify
```

成功時會顯示：

```text
Gmail SMTP connection verified.
```

執行一次 Email outbox worker：

```bash
npm --workspace backend run job:email
```

此指令會處理目前待寄送的 Email 工作；本機不需要另外啟動常駐 worker。

## 十一、停止服務

Frontend 與 Backend 的 Terminal 分別按下 Control + C。

停止 PostgreSQL container，但保留本機資料：

```bash
docker compose stop postgres
```

下次重新啟動：

```bash
docker compose start postgres
```

## 十二、常見錯誤

### Bind for PostgreSQL port failed: port is already allocated

檢查 port 使用狀態：

```bash
lsof -nP -iTCP:55432 -sTCP:LISTEN
docker ps --format 'table {{.Names}}\t{{.Ports}}'
```

如果目前設定的 port 也被占用，選擇其他 port，例如 55433，並同步修改 .env：

```env
BADMINTON_DB_PORT=55433
DATABASE_URL=postgresql://badminton:badminton@localhost:55433/badminton?schema=public
```

BADMINTON_DB_PORT 與 DATABASE_URL 的 port 必須相同。

### P1000: Authentication failed

通常是 PostgreSQL container 使用的既有 volume 密碼與 .env 不一致。先確認 DATABASE_URL 的帳號、密碼與 port：

```env
DATABASE_URL=postgresql://badminton:badminton@localhost:55432/badminton?schema=public
```

如果本機資料可以全部刪除，才使用以下重置方式：

```bash
docker compose down -v
docker compose up -d postgres
npm --workspace backend run db:deploy
```

docker compose down -v 會刪除本機 PostgreSQL volume 與所有本機測試資料，請確認資料不需要保留後再執行。

### Environment variable not found: DATABASE_URL

確認目前是在專案根目錄，且 .env 存在：

```bash
pwd
ls -la .env
```

再重新執行：

```bash
npm --workspace backend run db:deploy
```

### Premium code 顯示已失效或無法啟用

確認輸入的是 Admin 剛產生的完整明碼，而不是 `codePrefix`。入會碼建立滿 7 天、已兌換或已撤銷都不能再使用。Premium 兌換另外需要 Portal 同步到有效且可辨識的預計畢業日；角色型入會碼只改角色，不會把會員資格變成 Premium。

## 十三、完整自動驗證

在不啟動開發伺服器的情況下，執行：

```bash
npm test
npm run typecheck
npm run build
```

資料庫整合 smoke（會建立並清理暫時會員、場次、入會碼、錢包交易、報到與現金帳）：

```bash
npm --workspace backend run smoke:db
```

預期輸出包含 `premiumTier: "PREMIUM"`、`walletBalance: 100`、`paymentMethod: "TOKEN"` 與 `retryCheckInIdsEqual: true`。

要以 Prisma Studio 查看資料庫：

```bash
npm --workspace backend run db:studio
```
```
