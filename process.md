# NCU MIS 羽球會員平台本機執行流程

本文件說明如何在本機啟動 PostgreSQL、Backend API 與 Frontend Web App，並測試 Portal 登入、Admin bootstrap 與 Gmail SMTP。

所有指令都在專案根目錄 /Users/ray/Desktop/mis_badminton 執行。

## 一、第一次設定

確認 Node.js 版本至少為 20：

~~~bash
node --version
~~~

建立 root .env。如果 .env 已經存在，不要覆蓋目前設定：

~~~bash
cd /Users/ray/Desktop/mis_badminton
test -f .env || cp .env.example .env
nano .env
~~~

本機資料庫設定必須使用同一個 port。建議使用 55432，避免與其他 PostgreSQL 服務衝突：

~~~env
BADMINTON_DB_PORT=55432
DATABASE_URL=postgresql://badminton:badminton@localhost:55432/badminton?schema=public
~~~

Frontend 與 Backend 的本機設定：

~~~env
VITE_API_BASE_URL=http://localhost:3000
VITE_DEV_PORT=5173
PORT=3000
FRONTEND_URL=http://localhost:5173
~~~

NCU Portal local OAuth 設定：

~~~env
PORTAL_CLIENT_ID=填入_NCU_Portal_Client_ID
PORTAL_CLIENT_SECRET=填入_NCU_Portal_Client_Secret
PORTAL_REDIRECT_URI=http://localhost:3000/api/v1/auth/portal/callback
PORTAL_SCOPES=identifier chinese-name student-id academy-records faculty-records email
~~~

Portal 後台的 local 設定必須完全對應：

~~~text
Single Sign-On URL
http://localhost:3000/api/v1/auth/portal

Return To Address
http://localhost:3000/api/v1/auth/portal/callback
~~~

Gmail SMTP 只在需要寄送重要通知 Email 時設定：

~~~env
GMAIL_SMTP_USER=你的Gmail帳號
GMAIL_SMTP_APP_PASSWORD=16位數AppPassword
GMAIL_SMTP_HOST=smtp.gmail.com
GMAIL_SMTP_PORT=465
EMAIL_FROM=你的Gmail帳號
~~~

GMAIL_SMTP_APP_PASSWORD 是 Gmail 的 App Password，不是 Gmail 登入密碼。不要將 .env 提交到 Git。

GCP 相關欄位在本機第一階段可以留白：

~~~env
GCP_PROJECT_ID=
GCP_REGION=asia-east1
GCS_BUCKET_NAME=
~~~

## 二、安裝套件與啟動資料庫

第一次執行或 package-lock.json 有變更時：

~~~bash
npm install
~~~

啟動 PostgreSQL：

~~~bash
docker compose up -d postgres
docker compose ps
~~~

確認 ncu-mis-badminton-postgres 狀態為 healthy 後，套用 Prisma migration：

~~~bash
npm --workspace backend run db:deploy
~~~

可執行資料庫完整 smoke test。此測試會建立暫時資料並在結束時清理：

~~~bash
npm --workspace backend run smoke:db
~~~

## 三、啟動 Backend API

開啟第一個 Terminal：

~~~bash
cd /Users/ray/Desktop/mis_badminton
npm run dev:api
~~~

Backend API 預設位址：

~~~text
http://localhost:3000
~~~

## 四、啟動 Frontend Web App

開啟第二個 Terminal：

~~~bash
cd /Users/ray/Desktop/mis_badminton
npm run dev:web
~~~

Frontend 預設位址：

~~~text
http://localhost:5173/login
~~~

## 五、基本健康檢查

開啟第三個 Terminal：

~~~bash
curl -i http://localhost:3000/api/v1/healthz
~~~

成功時會回傳 200 OK 與：

~~~json
{"status":"ok"}
~~~

未登入時測試目前會員：

~~~bash
curl -i http://localhost:3000/api/v1/me
~~~

未登入回傳 401 Unauthorized 是正確行為。

## 六、Portal 登入測試

1. 開啟 http://localhost:5173/login。
2. 按下「使用 NCU Portal 登入」。
3. 在 NCU Portal 完成登入。
4. 確認 callback 回到會員平台首頁，而不是錯誤頁。
5. 開啟個人資料，確認中文姓名、Portal Identifier、學號與 Email。
6. 使用瀏覽器重新整理後，確認 Session 仍然有效。

如果 Portal 選填欄位沒有資料，對應欄位會顯示「尚未提供」，不會阻止登入。

## 七、設定第一位 Admin

必須先使用 Portal 登入一次，讓該帳號建立在本機資料庫中。以 Portal Identifier 113403537 為例：

~~~bash
npm --workspace backend run admin:bootstrap -- 113403537
~~~

成功後登出並重新登入，再開啟：

~~~text
http://localhost:5173/admin
http://localhost:5173/admin/operations
~~~

admin:bootstrap 只允許在尚未存在 Admin 時執行一次。後續角色授權必須由既有 Admin 執行。

## 八、Admin 功能測試

使用 Admin 登入後，確認：

- 首頁會同時顯示「管理員」與「一般會員」資格。
- 左側導覽出現「管理總覽」與「管理操作」。
- 管理總覽的近期開放場次不會計算已經開始或過期的場次。
- 管理總覽不再顯示「待處理工作」卡片。
- 管理操作可以新增場次。
- 管理操作可以新增比賽公告。
- 管理操作可以搜尋會員並加值錢包。
- 管理操作可以發布所有會員、Premium、一般會員或指定會員通知。
- 右上角鈴鐺會顯示未讀通知數量。
- 個人資料中的「登出帳號」會先顯示確認視窗。

使用一般會員登入時，直接開啟 /admin 或 /admin/operations 應該被導回首頁；Backend API 也會回傳 403。

## 九、Gmail SMTP 測試

確認 .env 已填入 GMAIL_SMTP_USER、GMAIL_SMTP_APP_PASSWORD 與 EMAIL_FROM 後，執行：

~~~bash
npm --workspace backend run email:verify
~~~

成功時會顯示：

~~~text
Gmail SMTP connection verified.
~~~

執行一次 Email outbox worker：

~~~bash
npm --workspace backend run job:email
~~~

此指令會處理目前待寄送的 Email 工作；本機不需要另外啟動常駐 worker。

## 十、停止服務

Frontend 與 Backend 的 Terminal 分別按下 Control + C。

停止 PostgreSQL container，但保留本機資料：

~~~bash
docker compose stop postgres
~~~

下次重新啟動：

~~~bash
docker compose start postgres
~~~

## 十一、常見錯誤

### Bind for 0.0.0.0:5434 failed: port is already allocated

檢查 port 使用狀態：

~~~bash
lsof -nP -iTCP:55432 -sTCP:LISTEN
docker ps --format 'table {{.Names}}\t{{.Ports}}'
~~~

如果 55432 也被占用，選擇其他 port，例如 55433，並同步修改 .env：

~~~env
BADMINTON_DB_PORT=55433
DATABASE_URL=postgresql://badminton:badminton@localhost:55433/badminton?schema=public
~~~

BADMINTON_DB_PORT 與 DATABASE_URL 的 port 必須相同。

### P1000: Authentication failed

通常是 PostgreSQL container 使用的既有 volume 密碼與 .env 不一致。先確認 DATABASE_URL 的帳號、密碼與 port：

~~~env
DATABASE_URL=postgresql://badminton:badminton@localhost:55432/badminton?schema=public
~~~

如果本機資料可以全部刪除，才使用以下重置方式：

~~~bash
docker compose down -v
docker compose up -d postgres
npm --workspace backend run db:deploy
~~~

docker compose down -v 會刪除本機 PostgreSQL volume 與所有本機測試資料，請確認資料不需要保留後再執行。

### Environment variable not found: DATABASE_URL

確認目前是在專案根目錄，且 .env 存在：

~~~bash
pwd
ls -la .env
~~~

再重新執行：

~~~bash
npm --workspace backend run db:deploy
~~~

## 十二、完整自動驗證

在不啟動開發伺服器的情況下，執行：

~~~bash
npm test
npm run typecheck
npm run build
~~~

