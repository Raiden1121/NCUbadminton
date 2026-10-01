# Linode VPS Deployment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate the NCU MIS Badminton production runtime from GCP/Firebase/Cloud Run to one Linode VPS running Caddy, React, Fastify API, jobs, and PostgreSQL, with GitHub Actions deploying immutable images through GHCR and SSH.

**Architecture:** Keep the modular monolith and the existing `SERVICE_MODE=api/jobs` split. Package the frontend with Caddy, keep PostgreSQL private inside Docker Compose, invoke jobs through loopback-only systemd timers, and expose only the same-origin HTTPS site `https://ncumisbadminton.raiden121.work`.

**Tech Stack:** Node 22, npm workspaces, TypeScript, Fastify, Prisma, PostgreSQL 16, Docker, Docker Compose, Caddy, Ubuntu 24.04 LTS, systemd, GitHub Actions, GHCR, native OpenSSH.

**Spec:** [docs/superpowers/specs/2026-10-01-linode-vps-deployment-design.md](../specs/2026-10-01-linode-vps-deployment-design.md)

## Global Constraints

- One Linode VPS hosts the web frontend, API, jobs service, and PostgreSQL 16.
- The production origin is `https://ncumisbadminton.raiden121.work`.
- Caddy terminates HTTPS and routes the same origin to the frontend and API.
- Host `systemd` timers replace Cloud Scheduler for recurring jobs.
- GitHub Actions validates changes and deploys approved immutable images to the VPS over SSH.
- Competition attachments, GCS/Object Storage, automated backups, retention, restore drills, and high availability are out of scope.
- PostgreSQL is never exposed on a public host port; the jobs port is loopback-only.
- Production secrets stay in a root-owned VPS environment file and never enter Git, Docker build arguments, frontend assets, or logs.
- Existing business rules and public API behavior remain unchanged except for removing the unused attachment/GCS boundary.
- Do not run the retired GCP Pulumi deployment during migration.
- Do not run `git add`, `git commit`, merge, push, or production deployment unless separately requested by the user.

## Review Focus

- **Attachment boundary:** production configuration and OpenAPI must not require GCS or advertise the removed attachment endpoint; cover with config and route-inventory tests in Task 1.
- **Same-origin authentication:** the production frontend URL, secure cookies, CORS origin, and Portal callback must all use `https://ncumisbadminton.raiden121.work`; cover with runtime config assertions and deployment smoke checks in Tasks 1 and 6.
- **Job isolation:** public API must not expose internal job routes, while the loopback jobs service must accept the exact internal token; cover with route-mode integration tests and timer smoke checks in Tasks 3 and 6.
- **Migration/runtime dependency split:** the migration image must contain Prisma CLI while the API runtime remains pruned of development dependencies; cover with image build and command checks in Task 2.
- **Database exposure and persistence:** Compose must keep PostgreSQL on the internal network and retain data across container recreation; cover with Compose config assertions and VPS restart checks in Tasks 3 and 6.

---

### Task 1: Remove the unused attachment and GCS runtime boundary

**Files:**
- Modify: `backend/packages/config/src/index.ts`
- Modify: `backend/packages/config/tests/config.test.ts`
- Modify: `backend/src/server.ts`
- Modify: `backend/src/app.ts`
- Modify: `backend/src/routes/types.ts`
- Modify: `backend/src/routes/schemas.ts`
- Modify: `backend/src/routes/serializers.ts`
- Modify: `backend/tests/integration/openapi-routes.test.ts`
- Modify: `backend/tests/integration/platform-routes.test.ts`
- Modify: `backend/packages/api-contract/src/openapi.ts`
- Modify: `doc/api-contract.md`
- Modify: `.env.example`
- Modify: `backend/package.json`
- Modify: `package-lock.json`
- Delete: `backend/src/routes/storage-routes.ts`
- Delete: `backend/src/modules/storage/application/storage-service.ts`
- Delete: `backend/src/modules/storage/domain/upload.ts`
- Delete: `backend/src/modules/storage/infrastructure/gcs-signed-upload-port.ts`
- Delete: `backend/tests/unit/upload.test.ts`

**Interfaces:**
- Consumes: `AppConfig`, `AppDependencies`, the public route inventory test, and the existing API contract document.
- Produces: a production configuration that has no `GCS_BUCKET_NAME`, an API app with no storage dependency, and an OpenAPI document with no attachment-upload operation.

- [ ] **Step 1: Write the failing configuration and contract assertions.**

  Add a production configuration fixture in `backend/packages/config/tests/config.test.ts` containing all remaining required production values and assert that `loadConfig` succeeds without `GCS_BUCKET_NAME`. Add an assertion in the OpenAPI/route inventory tests that `POST /api/v1/admin/competitions/{competitionId}/attachment-upload-url` is absent and that the route inventory still exactly matches the OpenAPI document.

- [ ] **Step 2: Run the focused tests to verify they fail for the current GCS contract.**

  Run:

  ```bash
  npm test -- backend/packages/config/tests/config.test.ts backend/tests/integration/openapi-routes.test.ts
  ```

  Expected: the production configuration test fails because `GCS_BUCKET_NAME` is currently required, and the route assertion fails because the attachment route is currently registered/documented.

- [ ] **Step 3: Remove the GCS configuration and runtime wiring.**

  Remove `GCS_BUCKET_NAME` from the config schema and production required list, remove the storage imports and dependency injection from `backend/src/server.ts`, remove storage route registration from `backend/src/app.ts`, remove the `storage` dependency from `AppDependencies`, and remove the upload schema/serializer/API contract entries. Remove `@google-cloud/storage` with npm so `package-lock.json` remains generated by npm rather than edited manually. Remove the storage implementation and its unit test. Keep all non-storage competition routes unchanged.

- [ ] **Step 4: Update the development environment and documentation contract.**

  Remove GCP/GCS runtime variables from `.env.example` and remove the attachment endpoint from `doc/api-contract.md`. Do not add a local filesystem upload replacement; the feature is explicitly out of scope.

- [ ] **Step 5: Run the focused tests and repository checks.**

  Run:

  ```bash
  npm test -- backend/packages/config/tests/config.test.ts backend/tests/integration/openapi-routes.test.ts backend/tests/integration/platform-routes.test.ts
  npm run typecheck
  git diff --check
  ```

  Expected: all focused tests, typecheck, and whitespace checks pass; no active application file references `GCS_BUCKET_NAME`, `GcsSignedUploadPort`, or the attachment-upload route.

### Task 2: Build separate API, migration, and Caddy web images

**Files:**
- Modify: `backend/Dockerfile`
- Create: `deploy/web.Dockerfile`
- Create: `deploy/Caddyfile`
- Modify: `.github/workflows/validate.yml`

**Interfaces:**
- Consumes: the root npm workspace, `frontend`, the shared backend packages, `backend/Dockerfile`, and the production domain supplied at Caddy runtime as `APP_DOMAIN`.
- Produces: `api`, `migrate`, and `web` images tagged by Git SHA; the migration image runs `npx prisma migrate deploy --schema backend/prisma/schema.prisma`; the web image serves `/srv` through Caddy and proxies `/api/*` to `api:3000`.

- [ ] **Step 1: Add image-level failing checks for the migration target and web image.**

  Extend the validation commands to build `backend/Dockerfile --target migration` and `deploy/web.Dockerfile`, then run `docker run --rm --entrypoint id` against the API image and `docker run --rm --entrypoint caddy -e APP_DOMAIN=example.com` to execute `caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile` in the web image. Run the new checks before adding the targets so the migration target/web Dockerfile checks fail with missing target/file errors.

- [ ] **Step 2: Add the `migration` target without changing the non-root runtime image.**

  Add a `migration` stage based on the existing dependency/build stage, retain Prisma CLI and the generated client there, and set its command to `npx prisma migrate deploy --schema backend/prisma/schema.prisma`. Keep the existing runtime stage pruned with `npm prune --omit=dev`, `USER node`, port 3000, and `backend/dist/src/server.js` entrypoint. Do not copy secrets into either image.

- [ ] **Step 3: Create the web image and same-origin Caddyfile.**

  Build the frontend with the existing npm workspace and package dependencies, then copy `frontend/dist` into a Caddy runtime image. Configure `deploy/Caddyfile` to use `{$APP_DOMAIN}`, serve `/srv`, return 404 for `/internal/*`, fall back to `/index.html` for other SPA routes, proxy only `/api/*` to `api:3000`, enable compression, and preserve the security headers currently configured for Firebase Hosting. Do not include any frontend secret or GCS setting.

- [ ] **Step 4: Run image checks to verify the targets pass.**

  Run:

  ```bash
  docker build -f backend/Dockerfile --target runtime -t ncu-mis-badminton-api:ci .
  docker build -f backend/Dockerfile --target migration -t ncu-mis-badminton-migrate:ci .
  docker build -f deploy/web.Dockerfile -t ncu-mis-badminton-web:ci .
  test "$(docker run --rm --entrypoint id ncu-mis-badminton-api:ci -u)" != "0"
  docker run --rm --entrypoint caddy -e APP_DOMAIN=example.com ncu-mis-badminton-web:ci validate --config /etc/caddy/Caddyfile --adapter caddyfile
  ```

  Expected: all images build, the API runtime UID is non-root, and Caddy reports a valid configuration.

### Task 3: Add production Compose, loopback jobs, and systemd timers

**Files:**
- Create: `deploy/docker-compose.production.yml`
- Create: `deploy/.env.production.example`
- Create: `deploy/scripts/run-job.sh`
- Create: `deploy/scripts/validate-compose.sh`
- Create: `deploy/systemd/ncu-mis-badminton-job@.service`
- Create: `deploy/systemd/ncu-mis-badminton-no-show.timer`
- Create: `deploy/systemd/ncu-mis-badminton-cleanup.timer`
- Create: `deploy/systemd/ncu-mis-badminton-email.timer`
- Create: `deploy/scripts/bootstrap-vps.sh`
- Create: `deploy/scripts/rollout.sh`

**Interfaces:**
- Consumes: `api`, `migrate`, and `web` image names/tags; `/opt/ncu-mis-badminton`; `/srv/ncu-mis-badminton/postgres`; `/srv/ncu-mis-badminton/caddy`; and the production environment file.
- Produces: Compose services named `postgres`, `api`, `jobs`, `migrate`, and `web`; jobs reachable from the host only at `127.0.0.1:3001`; PostgreSQL reachable only by the internal Compose network; three enabled systemd timers.

- [ ] **Step 1: Define the failing Compose assertions.**

  Add a shell validation script at `deploy/scripts/validate-compose.sh` that renders `docker compose -f deploy/docker-compose.production.yml --env-file deploy/.env.production.example config`, asserts the `jobs` binding is `127.0.0.1:3001`, and fails if a PostgreSQL host port or a public 3000 binding appears. Run it before the Compose file exists to verify the check fails for the missing runtime definition.

- [ ] **Step 2: Implement the production Compose topology.**

  Define a private `internal` network for `api`, `jobs`, and `postgres`, an edge network shared by `web` and `api`, a PostgreSQL healthcheck, host-backed PostgreSQL and Caddy data paths, `restart: unless-stopped`, bounded Docker log rotation, and `depends_on` health conditions. Use environment-driven immutable image references and keep `migrate` as a one-shot service invoked with `docker compose run --rm migrate`, not as a long-running container.

- [ ] **Step 3: Implement the systemd job command and timers.**

  Make `run-job.sh` accept exactly `no-show`, `cleanup`, or `email`, read `INTERNAL_JOB_TOKEN` from the root-only environment file, and POST to `http://127.0.0.1:3001/internal/jobs/<name>` with `X-Internal-Job-Token`. Reject unknown job names before making a request. Define timers for every 5 minutes, every 10 minutes, and every minute in `Asia/Taipei`, each targeting the templated service. Do not route these paths through Caddy.

- [ ] **Step 4: Implement VPS bootstrap and rollout scripts.**

  `bootstrap-vps.sh` creates `/opt/ncu-mis-badminton`, `/srv/ncu-mis-badminton/postgres`, and `/srv/ncu-mis-badminton/caddy`, installs the Compose assets and systemd units, applies ownership/mode requirements, and enables the timers without writing application secrets. `rollout.sh <image-tag>` records the previous tag, renders the Compose project with the new tag, pulls the images, runs the migration service, starts `web`, `api`, and `jobs`, and verifies the local health endpoint before returning success. It must stop on errors and leave the previous tag available for manual rollback.

- [ ] **Step 5: Run local Compose validation and shell checks.**

  Run:

  ```bash
  bash deploy/scripts/validate-compose.sh
  shellcheck deploy/scripts/*.sh
  git diff --check
  ```

  On Ubuntu during VPS bootstrap, also run:

  ```bash
  systemd-analyze verify /etc/systemd/system/ncu-mis-badminton-job@.service /etc/systemd/system/ncu-mis-badminton-*.timer
  ```

  Expected: Compose renders without a public PostgreSQL port, shell scripts pass static checks, and systemd accepts every unit.

### Task 4: Replace GCP deployment workflows with GHCR/SSH workflows

**Files:**
- Modify: `.github/workflows/validate.yml`
- Delete: `.github/workflows/deploy.yml`
- Delete: `.github/workflows/migrate-production.yml`
- Create: `.github/workflows/deploy-vps.yml`
- Create: `.github/workflows/migrate-vps.yml`
- Create: `.github/scripts/validate-vps-workflows.sh`

**Interfaces:**
- Consumes: `deploy/web.Dockerfile`, the API migration target, `deploy/scripts/rollout.sh`, GitHub `production` environment, and GHCR package permissions.
- Produces: a PR/main validation gate, a manually approved commit-SHA deployment workflow, and a manually confirmation-gated VPS migration workflow using native OpenSSH.

- [ ] **Step 1: Add workflow-level failing assertions.**

  Add `.github/scripts/validate-vps-workflows.sh`. It must fail when active VPS workflows contain GCP/Firebase deploy actions and must assert that the VPS deployment workflow contains `environment: production`, `packages: write`, native `ssh`, and the health URL. Run it before replacing the workflows so it fails against the current GCP-specific workflow files.

- [ ] **Step 2: Extend validation to build all production images.**

  Keep `npm ci`, Prisma generation, dependency audit, tests, typecheck, and build. Add API runtime, migration target, and web image builds; retain the non-root API UID assertion; call the Caddy validation and Compose validation scripts. Keep `permissions: contents: read` for validation.

- [ ] **Step 3: Implement `deploy-vps.yml`.**

  Trigger only through `workflow_dispatch`, require the `production` environment, serialize deployments with the `production-deploy` concurrency group, build and push `api`, `migrate`, and `web` images tagged with the selected commit SHA to GHCR, and deploy using native `scp`/`ssh` with `VPS_HOST`, `VPS_USER`, `VPS_SSH_PRIVATE_KEY`, `VPS_KNOWN_HOSTS`, and `VPS_APP_DIR`. Do not copy the VPS secret environment file. Invoke the remote rollout script and then curl `https://ncumisbadminton.raiden121.work/api/v1/healthz` with `--fail --show-error`.

- [ ] **Step 4: Implement `migrate-vps.yml`.**

  Trigger through `workflow_dispatch` with an input that must equal `MIGRATE`, require the production environment, connect through the same restricted SSH path, and run only the Compose migration service against the private `postgres` service. The workflow must not open a database port or run any GCP authentication action.

- [ ] **Step 5: Validate workflow text and deployment scripts.**

  Run `actionlint .github/workflows/*.yml`, `shellcheck deploy/scripts/*.sh`, and `bash .github/scripts/validate-vps-workflows.sh` in an environment containing those validators. Also run:

  ```bash
  if rg -n 'google-github-actions|gcloud|firebase-tools|Cloud Run|Cloud SQL' .github/workflows/deploy-vps.yml .github/workflows/migrate-vps.yml; then exit 1; fi
  ```

  Expected: `actionlint` and shellcheck pass; the active VPS workflows contain no GCP/Firebase deployment dependency; the only expected cloud-specific values are the Linode/GHCR deployment variables.

### Task 5: Update active documentation and retire GCP instructions

**Files:**
- Modify: `README.md`
- Modify: `doc/architecture.md`
- Modify: `doc/SECURITY_HARDENING.md`
- Modify: `doc/SECURITY_RELEASE_CHECKLIST.md`
- Modify: `infra/README.md`
- Create: `deploy/README.md`
- Create: `deploy/scripts/validate-docs.sh`

**Interfaces:**
- Consumes: the production Compose assets, systemd timers, workflow variable names, domain, and the accepted out-of-scope list from the spec.
- Produces: one copyable VPS bootstrap/deploy runbook and active documentation that no longer describes GCP as the production runtime.

- [ ] **Step 1: Write documentation checks for stale active deployment claims.**

  Add `deploy/scripts/validate-docs.sh`. It must assert that active `README.md`, `doc/architecture.md`, and `deploy/README.md` reference `ncumisbadminton.raiden121.work`, Docker Compose, Caddy, GHCR, systemd, and the VPS; they must not instruct operators to run Firebase Hosting, Cloud Run, Cloud Scheduler, or the old GCP deploy workflows. It must also assert that `infra/README.md` explicitly states that its Pulumi stack is retired and must not be run for this deployment.

- [ ] **Step 2: Rewrite the active architecture and setup documentation.**

  Replace the GCP topology in `README.md` and `doc/architecture.md` with the Linode topology, preserve domain boundaries and business rules, document same-origin API routing, and list the exact Portal callback. Update security documentation for Caddy, loopback jobs, the Linode firewall, root-only VPS environment files, and the fact that backups and attachments are not part of this release.

- [ ] **Step 3: Create the operator runbook.**

  Document Linode provisioning, SSH hardening, firewall ports, DNS `A` record, `/opt` and `/srv` paths, root-only environment setup, GHCR read-only pull credentials, bootstrap command, systemd enablement, migration command, health check, Portal callback registration, Gmail configuration, rollback to the previous image tag, and the explicit one-time PostgreSQL export/import cutover. Do not put real secrets, tokens, or credentials in the runbook.

- [ ] **Step 4: Verify documentation and links.**

  Run:

  ```bash
  git diff --check
  bash deploy/scripts/validate-docs.sh
  rg -n 'ncumisbadminton\.raiden121\.work|docker compose|Caddy|GHCR|systemd' README.md doc deploy
  ```

  Expected: active docs contain the target runtime and deployment instructions, GCP instructions are marked retired rather than presented as current, and the diff has no whitespace errors.

### Task 6: Provision, migrate data, and perform production cutover

**Files:**
- Use: `deploy/README.md`, `deploy/docker-compose.production.yml`, `deploy/scripts/bootstrap-vps.sh`, `deploy/scripts/rollout.sh`, and the two VPS workflows.
- No application source files are changed by this operational task.

**Interfaces:**
- Consumes: a Linode VPS public IPv4 address, DNS access for `raiden121.work`, authenticated access to the existing PostgreSQL source, registered NCU Portal production callback, Gmail SMTP credentials, and GitHub production environment variables/secrets.
- Produces: a running production site at `https://ncumisbadminton.raiden121.work`, restored PostgreSQL data, enabled systemd timers, and a verified GitHub deployment path.

- [ ] **Step 1: Provision and harden the VPS.**

  Provision Ubuntu 24.04 LTS at the initial shared/general-purpose target of approximately 2 vCPU, 4 GB RAM, and 50 GB SSD. Create a non-root deployment user, install Docker Engine/Compose, configure SSH keys, apply the Linode firewall for 22/80/443, and confirm 3000/3001/5432 are not publicly reachable.

- [ ] **Step 2: Configure DNS and Portal settings.**

  Add `A ncumisbadminton.raiden121.work -> <VPS IPv4>` and wait for DNS resolution. Register exactly `https://ncumisbadminton.raiden121.work/api/v1/auth/portal/callback` in the NCU Portal client. Configure the VPS production environment with the exact `FRONTEND_URL`, `PORTAL_REDIRECT_URI`, `TRUST_PROXY_HOPS=1`, secrets, database URL, and Gmail settings.

- [ ] **Step 3: Bootstrap the runtime and import the existing database.**

  Run `bootstrap-vps.sh`, start only PostgreSQL, perform the one-time authenticated export of the existing production PostgreSQL source, restore it into the VPS PostgreSQL 16 service, and compare critical table counts plus representative member, reservation, wallet, accounting, notification, and audit records. This export/import is cutover work, not an ongoing backup system.

- [ ] **Step 4: Deploy and enable jobs.**

  Trigger the approved `deploy-vps.yml` workflow with the selected commit SHA, verify the migration image completes, confirm Caddy obtains HTTPS, enable the three systemd timers, and verify the jobs service responds only on loopback. The deployment is not successful if the public health endpoint fails.

- [ ] **Step 5: Run the production smoke checklist.**

  Verify:

  ```bash
  curl --fail --silent --show-error https://ncumisbadminton.raiden121.work/api/v1/healthz
  test "$(curl --silent --show-error --output /tmp/ncu-public-job-response --write-out '%{http_code}' -X POST https://ncumisbadminton.raiden121.work/internal/jobs/no-show)" = "404"
  ```

  The first command must return the normal health JSON. The second request must not reach the jobs service through the public Caddy route and must return Caddy's explicit 404 response. Separately invoke the loopback job command with the correct token and verify no-show, cleanup, and email jobs complete. Complete Portal login, `/api/v1/me`, reservation, QR check-in, wallet, notification, and admin smoke tests with production-safe test data.

- [ ] **Step 6: Leave GCP decommissioning as a separate explicit action.**

  Do not run Pulumi and do not delete or restore GCP resources as part of this implementation plan. After the VPS smoke checklist passes, report the remaining GCP resources and billing state for a separate user-approved shutdown decision.

## Final verification

After all tasks, run the full local checks from the repository root:

```bash
npm test
npm run typecheck
npm run build
docker build -f backend/Dockerfile --target runtime -t ncu-mis-badminton-api:final .
docker build -f backend/Dockerfile --target migration -t ncu-mis-badminton-migrate:final .
docker build -f deploy/web.Dockerfile -t ncu-mis-badminton-web:final .
bash deploy/scripts/validate-compose.sh
bash deploy/scripts/validate-docs.sh
bash .github/scripts/validate-vps-workflows.sh
git diff --check
```

Expected: all application checks, image builds, Compose validation, deployment asset checks, and the live smoke checklist pass. Leave the resulting worktree uncommitted unless the user explicitly requests a commit.
