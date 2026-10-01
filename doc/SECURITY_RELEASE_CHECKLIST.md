# Security release checklist

這份清單用於 Linode VPS staging／production 核對。它不會自動執行 migration、部署或備份；每一步都要由部署操作者確認目標環境。本次 release 不包含附件、offsite backup 或 restore drill。

## Before deployment

- [ ] GitHub `production` environment 已設定 GHCR image registry、VPS host/user/app directory、pinned SSH private key 與 known hosts。
- [ ] VPS production environment file 位於 `/opt/ncu-mis-badminton/.env.production`，由 root 擁有且 mode `0600`；沒有 secret 進入 Git、Docker build args、frontend asset 或 workflow log。
- [ ] `FRONTEND_URL` 是 `https://ncumisbadminton.raiden121.work`。
- [ ] `PORTAL_REDIRECT_URI` 是 `https://ncumisbadminton.raiden121.work/api/v1/auth/portal/callback`，且已登記到 NCU Portal client。
- [ ] Gmail SMTP user、app password 與 sender 已配置在 VPS environment file。
- [ ] Linode firewall 只公開 TCP 80/443；SSH 22 已限制管理網段；3000、3001、5432 沒有 public ingress。

## Container and network checks

1. 確認 Docker Compose services 是 `postgres`、`api`、`jobs`、`migrate`、`web`。
2. 確認 PostgreSQL 只有 internal Compose network，沒有 host port。
3. 確認 jobs 只 bind `127.0.0.1:3001:3000`，Caddy 不 proxy `/internal/*`。
4. 確認 API image 使用非 root runtime，migration image 保留 Prisma CLI，web image 的 Caddy config 可通過 `caddy validate`。
5. 確認 Caddy header 包含 CSP、X-Frame-Options、Referrer-Policy、X-Content-Type-Options，並將 `/api/*` proxy 到 API。

## Staging smoke test

1. 以 production-like Compose assets 啟動 PostgreSQL、API、jobs 與 web；migration 只透過 migration image 執行。
2. 驗證：

```bash
curl --fail --silent --show-error https://ncumisbadminton.raiden121.work/api/v1/healthz
test "$(curl --silent --show-error --output /tmp/ncu-public-job-response --write-out '%{http_code}' -X POST https://ncumisbadminton.raiden121.work/internal/jobs/no-show)" = "404"
```

第二個請求必須被 Caddy 明確拒絕，不得落到 SPA `index.html` 或 jobs container。

3. 透過 root-only loopback command 分別執行 no-show、cleanup、email job，確認正確 token 成功、錯誤 token 回傳 401。
4. 以測試帳號完成 Portal login callback、`/api/v1/me`、預約、participant list、QR check-in、wallet、notification 與 admin smoke test。

## One-time database cutover

這次從既有 PostgreSQL 到 VPS 的 export/import 是一次性的 cutover 操作，不等同於長期備份系統：

1. 維護時段內，從受保護的 source connection 以 `pg_dump --format=custom --no-owner` 匯出。
2. 啟動 VPS PostgreSQL，將 dump 透過 private Compose network restore。
3. 比對 critical table counts 與代表性的 member、reservation、wallet、accounting、notification、audit records。
4. 執行 Prisma migration verification，再進行完整 smoke test。
5. 保留舊 runtime 直到 VPS health、login、business smoke 與三個 jobs 都通過；GCP resource shutdown 是另一個明確核准的動作。

## CI/CD checks

- [ ] `npm test`、`npm run typecheck`、`npm run build` 通過。
- [ ] API runtime、migration、web images 用 commit SHA tag 建置並通過非 root/Caddy/Compose checks。
- [ ] `deploy-vps.yml` 要求 GitHub `production` environment approval，並透過 pinned `ssh`/`scp` 執行 rollout。
- [ ] `migrate-vps.yml` 只有在輸入完全等於 `MIGRATE` 時才執行 private Compose migration。
- [ ] workflow 不複製 VPS secret environment file，也不開放 PostgreSQL public port。
