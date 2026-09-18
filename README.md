# NCU MIS 羽球會員平台

NCU MIS 羽球社的 GCP-native modular monolith：Portal 登入、會員資格、場地預約與候補、QR 報到、Token wallet、違規、公告通知與 Admin audit。

## 架構

- `frontend`：React + TypeScript + Vite + React Router + TanStack Query + Tailwind CSS，mobile-first。
- `backend`：Fastify + TypeScript REST API；所有排名、資格、Penalty、付款與報到規則在後端。
- `backend/packages/api-contract`：Zod response schemas 與 `/api/v1/openapi.json`。
- `backend/packages/config`、`backend/packages/shared`：環境設定與跨 domain 常數。
- `backend/prisma`：PostgreSQL schema 與 migration。
- `infra`：Pulumi Python GCP foundation；基礎資源與 Cloud Run 應用服務分兩階段建立。
- `.github/workflows`：CI 驗證、Cloud Run/Firebase 部署與手動確認的 Prisma migration。

## GCP 部署架構

- Firebase Hosting 提供前端，並將 `/api/**` rewrite 到公開的 `ncu-mis-badminton-api` Cloud Run service。
- `ncu-mis-badminton-api` 與 `ncu-mis-badminton-jobs` 使用同一個 container image；前者設定 `SERVICE_MODE=api`，後者設定 `SERVICE_MODE=jobs`。
- API service 提供會員與管理員 API；jobs service 僅提供 Cloud Scheduler 使用的背景工作路由，採 internal ingress，不作為前端公開入口。
- Cloud SQL PostgreSQL 儲存正式資料，Cloud Run 透過 Cloud SQL Auth Proxy sidecar 連線；附件使用受權限控管的 Cloud Storage bucket。
- Cloud Scheduler 透過 OIDC `Authorization` 與 `X-Internal-Job-Token` 呼叫 jobs service。完整資源與 Secret Manager 設定請看 [infra/README.md](infra/README.md)。

頂層目錄固定分為：

```text
frontend/                 React web app；front.html 是視覺 demo
backend/                  Fastify API、Prisma、jobs 與 backend/packages
infra/                    Pulumi GCP infrastructure
doc/                      架構、API、Portal 指南與原始規格
```

完整設計請看 [doc/architecture.md](doc/architecture.md)、[doc/api-contract.md](doc/api-contract.md)、[doc/PORTAL_LOGIN_DEVELOPMENT.md](doc/PORTAL_LOGIN_DEVELOPMENT.md) 與 [doc/EMAIL_SMTP_DEVELOPMENT.md](doc/EMAIL_SMTP_DEVELOPMENT.md)。

## 本機啟動

```bash
cp .env.example .env
npm install
docker compose up -d
npm --workspace backend run db:deploy
npm run dev:api
npm run dev:web
```

workspace scripts 會自動讀取 repository root 的 `.env`，不需要另外複製到 `backend/` 或 `frontend/`。若 `5434` 已被其他 PostgreSQL 容器占用，請先在 root `.env` 將 `BADMINTON_DB_PORT` 與 `DATABASE_URL` 一起改成未使用的 port，例如 `55432`。

前端：<http://localhost:5173/login>；API：<http://localhost:3000>。Docker 預設使用 host port `5434`，若被占用可設定 `BADMINTON_DB_PORT` 與 `DATABASE_URL` 使用其他 port。

## 驗證

```bash
npm test
npm run typecheck
npm run build
```

部署與 GitHub Actions 設定請依 [infra/README.md](infra/README.md) 執行；它包含 Pulumi foundation/app 兩階段、Secret Manager、Workload Identity Federation、Cloud SQL migration 與 smoke checklist。本 repository 不會自動 `git add`、commit、push 或執行正式部署。
