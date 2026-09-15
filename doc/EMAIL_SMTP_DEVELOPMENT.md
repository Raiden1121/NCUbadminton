# Gmail SMTP 開發與測試指南

本專案的後端以 Gmail SMTP 寄送重要通知信件，使用 Gmail「應用程式密碼」登入 SMTP。帳號密碼只放在 repository root 的 `.env`，不會進入 React/Vite，也不會寫入資料庫或 log。

## 一、準備一個寄信用 Gmail 帳號

建議建立一個專門給平台寄信的 Gmail 帳號，例如 `ncu.mis.badminton@gmail.com`，不要直接使用個人主要帳號。這個帳號的寄件權限會交給後端使用，因此 App Password 不可以分享給其他人。

Google 的 App Password 必須先開啟兩步驟驗證；Google 產生的是一組 16 字元的應用程式密碼，不是 Gmail 一般登入密碼。官方說明：[使用應用程式密碼登入](https://support.google.com/accounts/answer/185833?hl=zh-Hant)。

### Gmail／Google Account 設定步驟

1. 用準備寄信的 Gmail 帳號登入 <https://myaccount.google.com/>。
2. 開啟「安全性」頁面，在「您可以登入 Google 的方式」找到「兩步驟驗證」並完成設定。建議使用 Google Prompt 或驗證器 App，並保留一個可用的復原方式。
3. 完成兩步驟驗證後，開啟 <https://myaccount.google.com/apppasswords>。如果頁面要求重新驗證，照指示完成。
4. 在「應用程式名稱」輸入 `NCU MIS Badminton`，按「建立」。
5. 複製畫面顯示的 16 字元 App Password。它通常會以分組空白顯示；貼到 `.env` 時移除空白，只保留 16 個字元。
6. 不要把 App Password 貼到聊天、Git、issue、截圖或前端程式碼；遺失時重新建立一組即可。

App Password 選項可能因公司／學校管理員政策、Advanced Protection，或只使用安全金鑰的兩步驟驗證而不顯示。若看不到該選項，先確認兩步驟驗證已完成；Google Workspace 帳號仍可能被管理員禁止使用。這種情況請改用管理員允許的寄信方式，或使用專用個人 Gmail／Gmail API OAuth，不要改用一般 Gmail 密碼。[Google 官方限制說明](https://support.google.com/accounts/answer/185833?hl=zh-Hant)

## 二、填入 root `.env`

`.env` 必須位於專案根目錄 `/Users/ray/Desktop/mis_badminton/.env`。不要建立 `frontend/.env` 或把後端密碼寫成 `VITE_` 開頭。

```env
# Backend-only Gmail SMTP settings
GMAIL_SMTP_USER=ncu.mis.badminton@gmail.com
GMAIL_SMTP_APP_PASSWORD=abcdefghijklmnop
GMAIL_SMTP_HOST=smtp.gmail.com
GMAIL_SMTP_PORT=465
EMAIL_FROM=ncu.mis.badminton@gmail.com
```

欄位意義：

- `GMAIL_SMTP_USER`：完整 Gmail 帳號，例如 `name@gmail.com`；Google Workspace Gmail 則填完整學校帳號。
- `GMAIL_SMTP_APP_PASSWORD`：剛建立的 App Password，不是 Gmail 一般密碼；不要保留顯示用空白。
- `GMAIL_SMTP_HOST`：固定使用 `smtp.gmail.com`。
- `GMAIL_SMTP_PORT`：推薦 `465`。程式會使用 SSL；若改成 `587`，程式會使用 STARTTLS。
- `EMAIL_FROM`：寄件人地址。最簡單且最不容易被 Gmail 拒絕的填法是和 `GMAIL_SMTP_USER` 完全相同。

Gmail 官方 SMTP 設定是 `smtp.gmail.com`，SSL 使用 465、TLS 使用 587，並以完整 email 與 App Password 驗證。[Google Workspace SMTP 官方設定](https://support.google.com/a/answer/176600?hl=zh-Hant)

如果 `EMAIL_FROM` 要填不同地址，必須先在 Gmail 的「帳戶與匯入」→「以這個地址寄送郵件」完成寄件地址驗證；否則請直接填 SMTP 帳號本身。[Gmail 寄件地址／別名官方說明](https://support.google.com/mail/answer/22370?hl=zh-Hant)

## 三、驗證 SMTP，但不寄信

修改 `.env` 後，在專案根目錄執行：

```bash
npm --workspace backend run email:verify
```

成功時會顯示：

```text
Gmail SMTP connection verified.
```

這個指令只會連線並驗證 SMTP，不會建立或寄出測試信。它不會輸出 App Password。

常見失敗：

- `Invalid login`、`Username and Password not accepted`：通常是用了 Gmail 一般密碼、App Password 貼錯、包含顯示用空白，或兩步驟驗證／App Password 已失效。
- 看不到 App Password：檢查兩步驟驗證、Workspace 管理員政策、Advanced Protection 與安全金鑰設定。
- `ECONNREFUSED` 或 timeout：檢查網路、防火牆，以及 host 是否為 `smtp.gmail.com`；不要把 SMTP port 填成 PostgreSQL port。

如果變更了 Gmail 帳號的一般密碼，Google 會撤銷既有 App Password；此時要重新建立 App Password 並更新 `.env`。[Google App Password 官方說明](https://support.google.com/accounts/answer/185833?hl=zh-Hant)

## 四、實際寄送測試信

目前正常通知仍留在站內；只有重要通知、且會員有 email 時，才會建立待寄送的 email delivery。SMTP 驗證成功後：

1. 重新啟動 API，讓它讀取新的 `.env`：

   ```bash
   npm run dev:api
   ```

2. 透過 Admin 發布一則「重要」通知給有 email 的測試會員，或使用已建立的測試資料產生一筆重要通知。
3. 觸發 email worker：

   ```bash
   npm --workspace backend run job:email
   ```

4. 確認輸出中的 `sent` 增加，並檢查收件匣與 Gmail 寄件備份。

也可以在 API 已啟動時呼叫受保護的 internal job endpoint：

```bash
curl -i -X POST http://localhost:3000/internal/jobs/email \
  -H "Authorization: Bearer <你的 INTERNAL_JOB_TOKEN>"
```

預期回應類似：

```json
{ "scanned": 1, "sent": 1, "failed": 0 }
```

`scanned: 0` 代表目前沒有待寄送通知，不代表 SMTP 失敗；此時先建立一筆重要通知再重試。worker 會將成功項目標記為 `SENT`，失敗項目保留重試狀態。

## 安全檢查

- `.env` 不可提交；確認 `.gitignore` 仍忽略 `.env`。
- 不要將 `GMAIL_SMTP_APP_PASSWORD` 放入 frontend、`VITE_*`、HTML、localStorage、URL 或 log。
- 不要使用 Gmail 一般登入密碼，也不要為了相容舊系統而開啟 less-secure app access。
- 真正部署 GCP 時，將 Gmail 帳號與 App Password 放到 Secret Manager，再注入 Cloud Run；不要把 secret 寫進 Docker image 或 GitHub Actions log。
