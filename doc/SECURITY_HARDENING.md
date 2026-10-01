# Security hardening

## Runtime secrets

`SESSION_TOKEN_PEPPER`、`QR_TOKEN_PEPPER` 與 `PREMIUM_CODE_PEPPER` 現在是啟動必要欄位，不再使用 source code fallback。開發環境可放在未提交的 `.env`；production 只放在 VPS root-owned、mode `0600` 的 environment file。

```bash
openssl rand -hex 32
```

每個 secret 都要使用不同值。`.env` 只保留一行同名變數；若曾經重複設定，請刪除舊值後重新啟動 API。替換 session pepper 會使既有登入 session 失效；替換 QR 或 premium code pepper 會使舊 token/code 無法驗證，應在維護時段執行。

`INTERNAL_JOB_TOKEN` 在 production 只放在 VPS root-owned environment file。systemd job service 透過 loopback 呼叫 jobs container，使用 `X-Internal-Job-Token`；jobs port 不公開，不依賴外部 OIDC。

## RBAC and membership codes

- `requireAdmin()` 處理一般管理功能。
- `requireSuperAdmin()` 處理角色異動與管理員角色入會碼。
- `ADMIN` 只能建立及查看 `PREMIUM_MEMBERSHIP` code。
- `ADMIN_ROLE` 與 `SUPER_ADMIN_ROLE` code 只能由 `SUPER_ADMIN` 建立、查看，且必須綁定一位指定會員。
- 舊的未綁定管理員 code 一律視為無效；指定會員以外的帳號不能兌換。
- 管理員角色 code 沿用現有會員選擇元件，不改變管理操作頁的 UI 結構。

## HTTP protections

Fastify 使用 `TRUST_PROXY_HOPS` 控制可信代理 hop 數；本機預設為 `0`，Caddy behind production 設定為 `1`。不使用無限制的 `trustProxy: true`。

Portal login、callback、Premium code redeem/create 使用比全域更嚴格的 rate limit。production 的 OpenAPI JSON 只允許 `SUPER_ADMIN` 讀取，development/test 維持可讀。

Caddy 透過 `deploy/Caddyfile` 加入 CSP、X-Frame-Options、Referrer-Policy 與 X-Content-Type-Options，並只將 `/api/*` proxy 到 API；`/internal/*` 在 SPA fallback 前明確回傳 404。Linode firewall 只允許必要的 SSH、HTTP、HTTPS ingress。

## CI/CD security checks

Validate workflow 會執行：

1. `npm audit --omit=dev --omit=optional --audit-level=high`
2. Prisma client generation
3. tests、typecheck、build
4. Docker API、migration、web image build，API non-root runtime UID assertion，Caddy config validation 與 Compose port validation

目前不使用 `npm audit fix --force`。附件與 GCS/Object Storage runtime boundary 已移除；若 audit 只剩 transitive moderate issue，需先升級相容的上游套件並重新跑 migration、integration tests。

`Security Baseline` workflow 只接受手動輸入的 staging URL，使用 OWASP ZAP Baseline 掃描並產生報告，初期不阻擋部署，也不應指向 production。

API Docker image 在 runtime stage 執行 `npm prune --omit=dev`，正式 image 不包含 Prisma CLI、Vitest 等 development dependencies。
