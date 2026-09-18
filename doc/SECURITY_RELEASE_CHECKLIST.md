# Security release checklist

這份清單用於本次安全修整上線前的 staging／production 核對。它不會自動執行 migration、部署或備份；每一步都要由部署操作者確認目標環境。

## Penalty migration 備份與核准

在執行 `db:deploy` 前，先確認目前使用的 `DATABASE_URL` 指向正確的資料庫，並建立 timestamped custom-format 備份：

```bash
pg_dump --format=custom --table='public."Penalty"' "$DATABASE_URL" \
  > "penalty-$(date +%Y%m%d-%H%M%S).dump"
```

記錄以下資訊：

- migration：`20260918143000_fixed_bimonthly_penalty_cycle`
- database target、執行時間與操作者
- dump 檔案保存位置與 checksum
- 是否已在 disposable／staging database 以 `pg_restore --list` 驗證可讀取
- production deploy 核准人

這個 migration 只應調整目前有效、且原本 `endAt` 早於目前兩個月週期邊界的 Penalty；歷史 `Violation` 不應被修改。上線前後請抽樣比對 active Penalty 的 `startAt`、`endAt`，確認沒有非預期延長。

## Staging smoke test

1. 將相同 container image 部署到 staging 的兩個 Cloud Run service：
   - `ncu-mis-badminton-api`：`SERVICE_MODE=api`
   - `ncu-mis-badminton-jobs`：`SERVICE_MODE=jobs`
2. 確認 jobs service 是 internal-only，且只有 Scheduler service account 具有 `roles/run.invoker`；不可出現 `allUsers`。
3. 確認 Scheduler 的 `Authorization` 是 OIDC，`X-Internal-Job-Token` 是 Secret Manager 注入的共享 token。
4. 從 Firebase staging host 驗證：

```bash
curl -sS -I https://STAGING_FRONTEND_HOST/
curl -sS -i https://STAGING_FRONTEND_HOST/api/v1/healthz
```

檢查 CSP 的 `connect-src` 包含實際前端 API origin；目前同 origin Firebase rewrite 使用 `connect-src 'self'`。

5. 以測試帳號完成 Portal login callback、`/api/v1/me`、預約場次與 participant list smoke test。
6. 從公開 API 確認以下路徑不是可用的 jobs endpoint：

```bash
curl -sS -i -X POST https://STAGING_API_HOST/internal/jobs/no-show
```

這個請求應由公開 API service 回傳 404；排程工作應只透過 Cloud Scheduler 呼叫 private jobs service，並同時通過 Cloud Run IAM、OIDC 與 `X-Internal-Job-Token`。不要用 Firebase frontend host 測這個 404，因為 SPA catch-all 可能回傳 `index.html`。

## Migration staging verification

在 disposable／staging database 執行：

```bash
npm --workspace backend run db:deploy
```

執行前後記錄目前有效 Penalty 的 `id`、`startAt`、`endAt`，確認只有預期的 `endAt` 變更。驗證完成後再依核准流程對 production 執行相同 migration。

## ZAP baseline

手動執行 `.github/workflows/security.yml` 時，只填 staging URL。`fail_action: false` 維持到 findings 完成分類；禁止將 production URL 或含真實會員資料的環境交給 ZAP。
