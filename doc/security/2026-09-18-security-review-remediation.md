# Security Review Remediation Implementation Plan

> This completed implementation plan is retained as the security remediation record.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 修正 review 指出的 Cloud Run internal job 邊界、participant opaque identifier、Docker runtime 使用者與 API contract drift，同時維持現有會員與管理員 UI/UX。

**Architecture:** Firebase Hosting 繼續提供前端並 rewrite `/api/**` 到公開 API Cloud Run service。背景工作改由同一個 container image 的獨立 `ncu-mis-badminton-jobs` Cloud Run service 提供；jobs service 使用 `internal` ingress、只授權 Cloud Scheduler service account，公開 API service 不再註冊 `/internal/jobs/*` 路由。場次名單維持顯示真實姓名，但把回傳的 participant `id` 改成以 session scope 的 HMAC 假名，並保留 route-level rate limit。

**Tech Stack:** TypeScript, Fastify, Prisma, Vitest, Docker, Pulumi Python, Cloud Run, Cloud Scheduler, Firebase Hosting, GitHub Actions.

**Spec:** `doc/prompt.md` and the 2026-09-18 security review supplied in the task.

## Global Constraints

- 不改變既有會員、管理員與系羽預約 UI/UX；participant 名單仍顯示姓名、狀態與順位。
- Firebase Hosting 的 `/api/**` rewrite 仍指向 `ncu-mis-badminton-api`。
- 公開 API 的 `allUsers` 只保留給 Firebase rewrite 所需的 API service；jobs service 不授權 `allUsers`。
- `/internal/jobs/*` 必須同時具備 Cloud Run internal ingress、Scheduler OIDC 與 `X-Internal-Job-Token`。
- 不執行 `npm audit fix --force`，不因目前 upstream moderate vulnerability 強行升級 major 版本。
- Penalty migration 上線前必須先備份 `public."Penalty"`；不修改既有 migration 歷史。
- 不刪除 `frontend/front.html` 或 `.playwright-cli/`，直到使用者明確確認這些已追蹤檔案可以移除。
- 不執行 `git add`、`git commit` 或 `git push`。

## Verified Baseline

- `npm audit --omit=dev --omit=optional --audit-level=high` 目前可通過；high findings 位於 dev dependency chain，正式 image 已執行 `npm prune --omit=dev`。
- `firebase.json` 已設定 CSP、`X-Frame-Options`、`Referrer-Policy` 與 `X-Content-Type-Options`。目前前端 production API client 預設使用同 origin `/api`，因此 `connect-src 'self'` 與現有 rewrite 一致；staging smoke test 仍需驗證實際部署設定。
- Cloud Scheduler 已把 OIDC 放在 `Authorization`，自訂共享 token 放在 `X-Internal-Job-Token`。
- `GET /api/v1/court-sessions/:id/participants` 已限制為已登入、OPEN、尚未開始的場次，並只回傳姓名與順位資訊；目前唯一需要修正的是 `id` 直接暴露 `User.id`。
- Penalty 週期 migration 會直接延長目前有效處分的 `endAt`；這是可逆性不足的部署風險，應以備份與上線前核准流程處理，不在本計畫中重寫已存在的 migration。

## Decision Gate

採用以下推薦方案即可執行：

**方案 A（推薦）：獨立 jobs Cloud Run service**

- `ncu-mis-badminton-api`: `INGRESS_TRAFFIC_ALL`，保留 Firebase rewrite 所需的公開 invoker。
- `ncu-mis-badminton-jobs`: `INGRESS_TRAFFIC_INTERNAL_ONLY`，只允許 `task_invoker` service account 呼叫。
- Cloud Scheduler 的三個 job 改呼叫 jobs service URL。
- `SERVICE_MODE=api|jobs` 控制兩個 service 註冊的路由；公開 API 不註冊 internal job handlers。

Cloud Run 官方文件明確列出同 project 的 Cloud Scheduler 可呼叫 `internal` ingress service；Firebase rewrite 仍可保留在公開 API service。若採方案 A，以下任務可依序實作。([Cloud Run ingress](https://docs.cloud.google.com/run/docs/securing/ingress))

**方案 B：維持單一 service，在應用層驗證 Google OIDC**

- 不新增 jobs service，但需在 Fastify route hook 驗證 Google OIDC issuer、audience、service account subject、exp/iat，再檢查 `X-Internal-Job-Token`。
- 這會增加 runtime JWT key rotation、audience 設定與整合測試複雜度；除非不希望維護第二個 Cloud Run service，否則不採用。

## Task 1: Split public API and scheduled jobs at the application boundary

**Files:**

- Modify: `backend/packages/config/src/index.ts`
- Modify: `backend/src/app.ts`
- Modify: `backend/src/server.ts`
- Modify: `backend/tests/integration/platform-routes.test.ts`
- Modify: `backend/packages/config/tests/config.test.ts`

**Interfaces:**

- Add `SERVICE_MODE: "api" | "jobs"` to `AppConfig`, defaulting to `"api"` for local/test builds.
- `buildApp()` keeps `/api/v1/healthz` available in both modes.
- `SERVICE_MODE=api` registers public `/api/**` routes and does not register `/internal/jobs/*`.
- `SERVICE_MODE=jobs` registers only health and the three internal job handlers needed by Scheduler.

- [x] **Step 1: Write failing route-isolation tests**

  Add tests that build the app with `SERVICE_MODE="api"` and job dependencies, then assert `POST /internal/jobs/no-show` returns 404. Add a second fixture with `SERVICE_MODE="jobs"` and assert the same endpoint returns 401 without both internal headers and succeeds with the existing OIDC test header plus `x-internal-job-token`.

- [x] **Step 2: Run the focused tests and verify the current shared route registration fails the isolation assertion**

  Run:

  ```bash
  npm test -- --run backend/tests/integration/platform-routes.test.ts
  ```

- [x] **Step 3: Add `SERVICE_MODE` to config and gate route registration**

  Register public API handlers only when `config.SERVICE_MODE === "api"`. Register `noShowJob`, `cleanupJob`, and `emailJob` handlers only when `config.SERVICE_MODE === "jobs"`. Keep `requireInternalJob()` as defense in depth in jobs mode.

- [x] **Step 4: Run focused config and route tests**

  ```bash
  npm test -- --run backend/packages/config/tests/config.test.ts backend/tests/integration/platform-routes.test.ts
  ```

  Expected: all existing auth, internal header, and route-isolation cases pass.

## Task 2: Provision and deploy the private jobs service

**Files:**

- Modify: `infra/__main__.py`
- Modify: `infra/README.md`
- Modify: `.github/workflows/deploy.yml`
- Test: `infra/__main__.py` syntax and Pulumi preview output

**Interfaces:**

- Create Cloud Run service `ncu-mis-badminton-jobs` from the same API image.
- Set `SERVICE_MODE=api` on the public service and `SERVICE_MODE=jobs` on the jobs service.
- Set jobs service ingress to `INGRESS_TRAFFIC_INTERNAL_ONLY`.
- Grant `roles/run.invoker` on jobs service only to `task_invoker`; remove the Scheduler invoker binding from the public API service.
- Point `no-show-job`, `cleanup-job`, and `email-job` at `jobs.uri` while retaining OIDC and `X-Internal-Job-Token`.

- [x] **Step 1: Refactor shared Cloud Run environment definitions**

  Extract the common secret/env list in `infra/__main__.py` so the two services receive identical database, pepper, Gmail, and GCS settings, with only `SERVICE_MODE` and service name differing.

- [x] **Step 2: Add the jobs service and IAM boundary**

  Define the jobs service with the same runtime service account and Cloud SQL proxy sidecar, set internal ingress, create the jobs-only invoker binding, and remove the public API Scheduler binding.

- [x] **Step 3: Point Scheduler at the jobs service**

  Replace `api.uri` in all three Scheduler targets with `jobs.uri`. Keep `Authorization` reserved for OIDC and keep the custom token in `x-internal-job-token`.

- [x] **Step 4: Update deployment workflow**

  Deploy the same image to both Cloud Run services, pass the configured project and region explicitly, and run Firebase Hosting deployment only after both services are updated.

- [ ] **Step 5: Validate infrastructure without applying it**

  ```bash
  python -m py_compile infra/__main__.py
  cd infra
  pulumi preview
  ```

  Confirm the preview has exactly one public API service, one internal jobs service, no `allUsers` invoker on jobs, and Scheduler URIs targeting jobs.

> Local `py_compile` passed. The current machine does not have the Pulumi CLI, so preview was not available; no Pulumi apply was attempted.

## Task 3: Remove the real User UUID from participant responses

**Files:**

- Create: `backend/src/modules/reservations/domain/participant-identity.ts`
- Modify: `backend/src/modules/reservations/infrastructure/prisma-reservation-store.ts`
- Modify: `backend/tests/unit/prisma-reservation-store.test.ts`
- Modify: `backend/tests/integration/reservations.test.ts`
- Modify: `backend/packages/api-contract/src/openapi.ts`

**Interfaces:**

- Add `participantPublicId(userId: string, courtSessionId: string, secret: string): string`.
- Derive the response id with HMAC-SHA256 over `courtSessionId:userId` using a server-side pepper already injected into the reservation store.
- Never return `reservation.user.id` or `adminParticipation.adminUser.id` from the participant endpoint.
- Keep `id: string` in the public contract and keep the existing frontend use as a React list key.

- [x] **Step 1: Write failing pseudonymization tests**

  Assert that the helper is deterministic for the same user/session pair, differs across sessions, and never equals the input UUID. Update the Prisma store fixture to expect the derived value instead of `user-1` and `admin-1`.

- [x] **Step 2: Run the focused reservation tests and verify the current UUID response fails**

  ```bash
  npm test -- --run backend/tests/unit/prisma-reservation-store.test.ts backend/tests/integration/reservations.test.ts
  ```

- [x] **Step 3: Implement the HMAC helper and use it for members and admins**

  Use a domain-prefixed HMAC input such as `session-participant:${courtSessionId}:${userId}`. Keep the name, kind, status, rank, and waitlist position unchanged.

- [x] **Step 4: Add a participant route rate limit without changing the UI**

  Set a route-level limit lower than the global 120/minute limit, such as 30 requests per minute, and add an integration assertion for the configured route option if the current Fastify test harness exposes it.

- [x] **Step 5: Run reservation, contract, and frontend tests**

  ```bash
  npm test -- --run backend/tests/unit/prisma-reservation-store.test.ts backend/tests/integration/reservations.test.ts backend/packages/api-contract/tests/openapi-contract.test.ts frontend/tests/reservation-flow.test.ts
  ```

## Task 4: Synchronize the route inventory and OpenAPI contract

**Files:**

- Modify: `backend/src/app.ts` or add a small route-inventory test helper
- Modify: `backend/packages/api-contract/src/openapi.ts`
- Create or modify: `backend/tests/integration/openapi-routes.test.ts`

**Interfaces:**

- Production `GET /api/v1/openapi.json` remains SUPER_ADMIN-only.
- Development/test access remains available for local tooling.
- The test compares registered public API method/path pairs with OpenAPI method/path pairs and reports every missing or extra route.

- [x] **Step 1: Write the route inventory assertion**

  Build the app with the existing test dependencies, collect `app.printRoutes()` or Fastify route metadata, normalize parameter syntax to OpenAPI braces, filter internal routes, and compare the sorted method/path set with `openApiDocument.paths`.

- [x] **Step 2: Run the test and record the current drift**

  ```bash
  npm test -- --run backend/tests/integration/openapi-routes.test.ts
  ```

- [x] **Step 3: Add or remove only the missing OpenAPI entries**

  Update schemas and paths so the contract describes the actual public API; do not expose the internal jobs service routes in the public OpenAPI document.

- [x] **Step 4: Run the OpenAPI and integration tests**

  ```bash
  npm test -- --run backend/tests/integration/openapi-routes.test.ts backend/packages/api-contract/tests/openapi-contract.test.ts backend/tests/integration/app.test.ts
  ```

## Task 5: Harden the container runtime and CI verification

**Files:**

- Modify: `backend/Dockerfile`
- Modify: `.github/workflows/validate.yml`
- Modify: `.github/workflows/deploy.yml`

**Interfaces:**

- Runtime image continues to contain only production dependencies and generated Prisma client.
- The API process runs as the non-root `node` user.
- CI keeps `npm audit --omit=dev --omit=optional --audit-level=high` as the production gate.

- [x] **Step 1: Add `USER node` after runtime files are copied and before `CMD`**

  Ensure the copied files are readable by the image user and keep port 3000 unchanged.

- [x] **Step 2: Add a CI container assertion**

  After the existing Docker build, run the image with `id -u` and assert it is not UID 0. Keep the existing audit command unchanged.

- [x] **Step 3: Run local validation**

  ```bash
  docker build -f backend/Dockerfile -t ncu-mis-badminton-api:ci .
  docker run --rm --entrypoint id ncu-mis-badminton-api:ci -u
  npm audit --omit=dev --omit=optional --audit-level=high
  ```

  Expected: image user is non-root and audit exits 0; the two known moderate `uuid` findings do not fail the gate.

## Task 6: Penalty migration release safety and staging checks

**Files:**

- Create: `doc/SECURITY_RELEASE_CHECKLIST.md`
- Review only: `backend/prisma/migrations/20260918143000_fixed_bimonthly_penalty_cycle/migration.sql`
- Review only: `firebase.json`

**Interfaces:**

- No change to historical Penalty records or migration SQL in this task.
- Production release requires a backup artifact for `Penalty` before `db:deploy`.
- Staging checks verify CSP/API connectivity, auth callback, internal jobs, and no accidental public jobs endpoint.

- [x] **Step 1: Document the Penalty backup command**

  The release checklist must require a timestamped custom-format dump of the Penalty table before deployment, for example:

  ```bash
  pg_dump --format=custom --table='public."Penalty"' "$DATABASE_URL" > "penalty-$(date +%Y%m%d-%H%M%S).dump"
  ```

  The checklist must also record the migration name, database target, operator, and restore verification status.

- [ ] **Step 2: Validate the migration in a disposable database**

  Run `npm --workspace backend run db:deploy` against a restored staging copy, then query active Penalty rows before and after migration to confirm only intended `endAt` values are extended to the fixed cycle boundary.

- [ ] **Step 3: Verify the deployed headers and rewrite**

  Use `curl -I` against the Firebase staging host and browser smoke tests for `/api/v1/healthz`, Portal login redirect, authenticated `/api/v1/me`, and participant loading. Confirm that the actual frontend API origin is allowed by CSP.

- [ ] **Step 4: Run the manual ZAP baseline only against staging**

  Use the existing `.github/workflows/security.yml` workflow with a staging URL. Keep `fail_action: false` until findings are classified; never pass the production URL.

## Final Verification

- [x] `npm test`
- [x] `npm run typecheck`
- [x] `npm run build`
- [x] `npm audit --omit=dev --omit=optional --audit-level=high`
- [x] `docker build -f backend/Dockerfile -t ncu-mis-badminton-api:ci .`
- [x] `python -m py_compile infra/__main__.py`
- [ ] `cd infra && pulumi preview`
- [x] `git diff --check`
- [ ] Staging smoke test confirms Firebase rewrite, CSP, Portal login, member participant list, Scheduler OIDC, internal token, and private jobs ingress.

The disposable-database migration check, deployed staging smoke test and ZAP scan remain release-operator steps; this execution did not touch a remote database or deployment.

## Deferred Cleanup Requiring Explicit Approval

- `frontend/front.html` is tracked but is not imported by Vite; remove it only after confirming it is no longer used as a design reference or handoff artifact.
- `.playwright-cli/` contains tracked screenshots, YAML snapshots, and console logs; add `.playwright-cli/` to `.gitignore` and remove the tracked artifacts only after confirming they are not needed for visual regression evidence.
