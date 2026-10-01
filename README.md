# NCU MIS 羽球會員平台

NCU MIS 羽球社的 modular monolith：Portal 登入、會員資格、場地預約與候補、QR 報到、Token wallet、違規、公告通知與 Admin audit。

## Repository architecture

- `frontend`：React + TypeScript + Vite + React Router + TanStack Query + Tailwind CSS，mobile-first。
- `backend`：Fastify + TypeScript REST API；所有排名、資格、Penalty、付款與報到規則在後端。
- `backend/packages/api-contract`：Zod response schemas 與 `/api/v1/openapi.json`。
- `backend/packages/config`、`backend/packages/shared`：環境設定與跨 domain 常數。
- `backend/prisma`：PostgreSQL schema 與 migration。
- `deploy`：Linode VPS 的 Docker Compose、Caddy、systemd 與 rollout assets。
- `infra`：已退休的舊 Pulumi infrastructure history，本次部署不得執行。

## Production architecture

Production runs on one Linode VPS for approximately 250 users:

- `https://ncumisbadminton.raiden121.work` is the only public origin.
- Caddy terminates HTTPS, serves the React SPA, proxies `/api/*` to the API, and returns 404 for `/internal/*` before SPA fallback.
- API and jobs use the same image with `SERVICE_MODE=api` and `SERVICE_MODE=jobs`.
- PostgreSQL 16 runs on the same VPS inside a private Docker Compose network. Ports 3000, 3001 and 5432 are not publicly exposed; jobs bind only to `127.0.0.1:3001`.
- Asia/Taipei systemd timers invoke no-show, cleanup and email jobs with `X-Internal-Job-Token`.
- GitHub Actions builds immutable commit-SHA images, pushes API/migration/web images to GHCR, and deploys through pinned SSH.
- The 1 GB VPS uses bounded Compose memory/CPU limits, low-memory PostgreSQL settings, approximately 2 GB swap, Docker log rotation, and a five-minute systemd resource monitor.

The NCU Portal callback is exactly `https://ncumisbadminton.raiden121.work/api/v1/auth/portal/callback`. Gmail SMTP remains an external integration. Attachments, GCS/Object Storage, automated backups, offsite retention, and high availability are not part of this release.

See [doc/architecture.md](doc/architecture.md) for domain and data boundaries, and [deploy/README.md](deploy/README.md) for the VPS runbook.

## Local development

```bash
cp .env.example .env
npm install
docker compose up -d
npm --workspace backend run db:deploy
npm run dev:api
npm run dev:web
```

The workspace scripts read the repository-root `.env`. Local PostgreSQL uses host port `5434` by default; if it is occupied, change `BADMINTON_DB_PORT` and the matching `DATABASE_URL` together.

Frontend: <http://localhost:5173/login>；API: <http://localhost:3000>。

## Verification

```bash
npm test
npm run typecheck
npm run build
bash deploy/scripts/validate-compose.sh
bash deploy/scripts/validate-docs.sh
bash .github/scripts/validate-vps-workflows.sh
```

The repository does not automatically run `git add`, commit, push, or production deployment.
