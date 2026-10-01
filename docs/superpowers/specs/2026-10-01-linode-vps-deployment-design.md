# Linode VPS Deployment Architecture

## Status

This document is the approved-design candidate for migrating the NCU MIS Badminton platform from the GCP-native deployment model to one Linode VPS. It defines the target architecture and migration boundaries; it does not itself deploy infrastructure or modify production data.

## Goal

Run the member platform for approximately 250 users on one Linode VPS with PostgreSQL on the same machine, use the existing domain `ncumisbadminton.raiden121.work`, and use GitHub Actions for repeatable CI/CD.

The first migration prioritizes a small operational footprint and a same-origin HTTPS application. Ongoing backups and attachment storage are explicitly outside this migration.

## Decisions and scope

The following decisions are fixed for this migration:

- One Linode VPS hosts the web frontend, API, jobs service, and PostgreSQL 16.
- The production origin is `https://ncumisbadminton.raiden121.work`.
- Caddy terminates HTTPS and routes the same origin to the frontend and API.
- Docker Compose is the runtime supervisor for application containers.
- Host `systemd` timers replace Cloud Scheduler for recurring jobs.
- GitHub Actions validates changes and deploys approved immutable images to the VPS over SSH.
- GitHub Container Registry (GHCR) stores API and web images.
- NCU Portal OAuth and Gmail SMTP remain external integrations.
- Competition attachments and all GCS/Object Storage integrations are out of scope and are removed from the production runtime boundary.
- Automated backups, retention policy, restore drills, and high availability are out of scope for this migration. The single-VPS data-loss risk is accepted as an explicit follow-up item.
- Existing GCP Pulumi resources are not used by the target runtime. The existing GCP infrastructure files are treated as retired migration history and must not be run during the cutover.

The migration does not change business rules for membership, reservation ranking, QR check-in, wallet, accounting, notifications, Portal identity, or audit logs.

## Target topology

```mermaid
flowchart LR
  B[Browser] -->|HTTPS| C[Caddy]
  C -->|static files| W[React/Vite web image]
  C -->|/api/*| A[Fastify API container\nSERVICE_MODE=api]
  T[systemd timers] -->|localhost jobs port\ninternal token| J[Fastify jobs container\nSERVICE_MODE=jobs]
  A --> DB[(PostgreSQL 16\nprivate Docker network)]
  J --> DB
  A --> P[NCU Portal\nOAuth Authorization Code]
  A --> E[Gmail SMTP]
  GH[GitHub Actions] -->|SSH deploy| VPS[Linode VPS]
  GH -->|push immutable images| R[GHCR]
  R --> VPS
```

The VPS services are:

| Service | Responsibility | Public exposure |
| --- | --- | --- |
| `web` / Caddy | HTTPS, static SPA files, `/api/*` reverse proxy | TCP 80 and 443 |
| `api` | Member and admin REST API | Only through Caddy |
| `jobs` | Internal no-show, cleanup, and email job routes | `127.0.0.1` jobs port only |
| `postgres` | Production relational data | No host port; internal Docker network only |

The API and jobs containers use the same application image with different `SERVICE_MODE` values, preserving the existing route boundary. The public API container registers normal application routes but not `/internal/jobs/*`; the jobs container registers only health and internal job routes.

## Network and HTTPS

DNS will contain an `A` record for `ncumisbadminton.raiden121.work` pointing to the Linode VPS IPv4 address. If an IPv6 address is deliberately configured, an `AAAA` record will be added at the same time; otherwise no `AAAA` record will be published.

Caddy will listen on ports 80 and 443, obtain and renew the certificate for `ncumisbadminton.raiden121.work`, serve the Vite build, reverse proxy `/api/*` to `api:3000`, and return an explicit 404 for `/internal/*` before the SPA fallback. The frontend will use the same origin for API requests, so production browser traffic does not require a cross-origin API host.

The production API configuration uses:

```text
FRONTEND_URL=https://ncumisbadminton.raiden121.work
PORTAL_REDIRECT_URI=https://ncumisbadminton.raiden121.work/api/v1/auth/portal/callback
TRUST_PROXY_HOPS=1
SESSION_COOKIE_NAME=ncu_mis_session
CSRF_COOKIE_NAME=ncu_mis_csrf
```

The NCU Portal client registration must contain the exact callback URI above. Production session and CSRF cookies remain secure cookies; the application does not move session tokens to local storage, query strings, or frontend build assets.

The Linode firewall will allow public TCP 80 and 443, restrict SSH TCP 22 to the administrator network where practical, and allow no public access to ports 3000, 3001, or 5432. Docker Compose publishes the jobs port only on loopback for the host timers and does not publish PostgreSQL.

## Containers and persistent paths

The production Compose project will live under `/opt/ncu-mis-badminton`. Runtime data is kept outside container writable layers:

```text
/srv/ncu-mis-badminton/
├── postgres/       PostgreSQL data volume
└── caddy/          Caddy certificate and configuration state
```

No application attachment volume is created because attachments are outside scope. The application image remains non-root at runtime, consistent with the current Docker security check.

The production Compose definition will use:

- `postgres:16-alpine` with a host-backed PostgreSQL data volume.
- The existing API image, updated only as needed to remove the GCS runtime boundary.
- A web image that builds the React/Vite frontend and packages the static output with Caddy.
- A separate migration image or Docker build target that retains Prisma CLI dependencies without adding them to the pruned API runtime image.
- `restart: unless-stopped` for long-running services.
- Docker log rotation limits so container logs cannot consume the VPS disk without bound.

The API `DATABASE_URL` uses the Compose service name and private port:

```text
postgresql://<user>:<password>@postgres:5432/badminton?schema=public
```

## Scheduled jobs

Cloud Scheduler is replaced by three host `systemd` timers that call the loopback-only jobs service with `POST` requests:

| Timer | Schedule | Endpoint |
| --- | --- | --- |
| No-show | Every 5 minutes, Asia/Taipei | `/internal/jobs/no-show` |
| Cleanup | Every 10 minutes, Asia/Taipei | `/internal/jobs/cleanup` |
| Email delivery | Every minute, Asia/Taipei | `/internal/jobs/email` |

Each request supplies `X-Internal-Job-Token`. The token is stored in a root-readable VPS environment file and injected into both the jobs container and the timer command. The jobs service remains inaccessible from the public Caddy routes. The existing constant-time token comparison and job idempotency rules remain in force.

## Runtime configuration and secrets

Production secrets are stored only on the VPS in a root-owned, mode `0600` environment file. They are not committed to Git, passed as Docker build arguments, copied into frontend assets, or printed in deployment logs.

The production configuration retains:

- PostgreSQL connection settings.
- Session, QR, and premium-code peppers.
- NCU Portal client ID, client secret, URLs, scopes, and exact redirect URI.
- Internal jobs token.
- Gmail SMTP user, app password, host, port, and sender.
- `NODE_ENV=production`, `SERVICE_MODE`, `FRONTEND_URL`, `PORT`, and `TRUST_PROXY_HOPS`.

The production configuration removes `GCS_BUCKET_NAME` and the GCS client dependency because the attachment feature is out of scope. The attachment route, storage application wiring, GCS adapter, related contract entry, and tests are removed or retired together so the repository cannot claim an unavailable upload capability.

## GitHub Actions CI/CD

The existing validation workflow remains the required quality gate and is extended to build both production images:

1. Check out the repository.
2. Install the locked npm dependencies.
3. Generate Prisma client and run the production dependency audit.
4. Run tests, typecheck, and application builds.
5. Build the API, migration, and web images.
6. Assert that the API runtime image does not run as UID 0.

The GCP-specific deploy workflow is replaced by a manually triggered `workflow_dispatch` VPS deployment workflow using the GitHub `production` environment. Production approval is required before the deployment job starts.

For an approved commit, the workflow:

1. Tags API, migration, and web images with the commit SHA.
2. Pushes the images to GHCR using the workflow package permission.
3. Connects to the VPS with native OpenSSH using a production environment SSH key and pinned known host.
4. Updates the server-side image tag reference without copying secrets from GitHub into the repository.
5. Pulls the immutable images with Docker Compose.
6. Runs the migration image with `prisma migrate deploy`.
7. Starts or updates `web`, `api`, and `jobs`.
8. Checks `https://ncumisbadminton.raiden121.work/api/v1/healthz` and fails the workflow if it is not successful.

The server has a read-only GHCR pull credential configured outside Git. The deployment user is restricted to the application deployment directory and the Compose commands required by the workflow. A failed health check stops the workflow and preserves the previous image tag for a manual rollback; database rollback is not automated.

The migration workflow is also manual and confirmation-gated. It performs the same server-side migration command against the VPS PostgreSQL service and never exposes PostgreSQL to the public Internet.

## Data migration and cutover

The one-time data migration is separate from the ongoing backup feature that is out of scope:

1. Re-check the live GCP state and confirm the source PostgreSQL instance is accessible before changing anything.
2. Do not run the old Pulumi deployment, because it can recreate the retired Cloud Run resources.
3. Export the existing production PostgreSQL database through an authenticated, protected connection.
4. Initialize PostgreSQL 16 on the VPS and restore the export.
5. Run Prisma migration verification and compare critical table counts and representative member, reservation, wallet, accounting, notification, and audit records.
6. Configure the production Portal callback and Gmail settings on the VPS.
7. Point DNS at the VPS and wait for Caddy HTTPS to become healthy.
8. Run login, `/api/v1/me`, reservation, check-in, admin, notification, and three job smoke tests.
9. Keep the old GCP resources untouched until the VPS smoke tests pass; decommissioning is a separate explicit action.

No attachment data is migrated because attachment storage is not part of this scope.

## Error handling and operational behavior

- Caddy returns the public frontend for SPA routes, proxies only `/api/*` to the API, and returns 404 for `/internal/*` rather than falling through to the SPA.
- The API retains structured errors, request IDs, rate limits, Helmet protections, CSRF checks, and redacted sensitive headers.
- The jobs service rejects missing or incorrect internal tokens with the existing unauthorized error.
- PostgreSQL connection failure prevents the API from reporting a healthy application state; Compose restart policy may restart the process but does not hide the failure from deployment smoke checks.
- A deployment must not be considered successful unless the public HTTPS health endpoint returns the expected JSON response.
- Logs are inspected with `docker compose logs` and systemd journal output; no GCP Logging or Monitoring resource is required for the first VPS deployment.

## Acceptance criteria

The migration design is considered implemented only when all of the following are verified:

- `https://ncumisbadminton.raiden121.work` serves the React application over HTTPS.
- `/api/v1/healthz` is reachable through the same origin and returns the expected healthy response.
- PostgreSQL is reachable from API and jobs containers but not from the public Internet.
- The API and jobs containers use separate `SERVICE_MODE` values and expose the intended route sets.
- All three systemd timers invoke the correct jobs endpoint and reject unauthenticated job requests.
- NCU Portal login completes using the exact production callback URI.
- Member, reservation, QR check-in, wallet, notification, and admin smoke tests pass against the VPS database.
- Prisma migrations run from the migration image and the production API image remains free of development-only tooling.
- GitHub Actions can deploy a commit-SHA image after production approval and can report a failed health check.
- No production runtime setting requires GCS, Firebase Hosting, Cloud Run, Cloud Scheduler, or attachment storage.
- `npm test`, `npm run typecheck`, `npm run build`, Docker image checks, Compose configuration validation, and deployment smoke checks pass.

## Explicit follow-up work

The following are intentionally not part of this migration and must not be silently represented as complete:

- Automated PostgreSQL and file backups, retention, offsite storage, and restore testing.
- High availability, a second VPS, failover, or managed PostgreSQL.
- Competition attachments or any other file upload capability.
- CDN, autoscaling, managed monitoring, or a full infrastructure-as-code replacement for Pulumi.





