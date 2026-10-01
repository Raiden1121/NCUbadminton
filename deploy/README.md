# Linode VPS deployment runbook

This runbook deploys the NCU MIS Badminton platform to one Linode VPS for approximately 250 users. The public origin is `https://ncumisbadminton.raiden121.work`.

The VPS runs Caddy, the React web image, the Fastify API, the internal jobs image, and PostgreSQL 16. GitHub Actions builds immutable commit-SHA images, pushes them to GHCR, and uses pinned SSH to invoke the rollout. Attachments, GCS/Object Storage, automated backups, offsite retention, high availability, CDN and autoscaling are outside this release.

## 1. Provision and harden the VPS

The current production VPS is Ubuntu 24.04 LTS on a 1 vCPU, 1 GB RAM and 25 GB SSD Nanode. This is a constrained low-resource profile for the current approximately 250-user pilot; resize after observing real memory, CPU and disk usage.

Create a non-root deployment user with an SSH key. On the VPS, install Docker Engine and the Docker Compose plugin using the official Docker instructions. Do not expose the Docker socket or PostgreSQL to the public Internet.

Apply the Linode firewall:

| Port | Exposure | Purpose |
| --- | --- | --- |
| TCP 22 | administrator network only | SSH and GitHub Actions rollout |
| TCP 80 | public | Caddy HTTP redirect and ACME challenge |
| TCP 443 | public | Caddy HTTPS |
| TCP 3000 | blocked | API container only |
| TCP 3001 | loopback only | systemd to jobs container |
| TCP 5432 | blocked | PostgreSQL private Compose network |

The deployment user must be able to run the narrowly scoped bootstrap/rollout commands with non-interactive `sudo`; keep the production environment file readable only by root. The GitHub workflows use `sudo -n`, so configure an audited sudoers rule for the required install, rollout and Compose migration commands and verify `sudo -n docker compose version` before enabling CI/CD. A password prompt cannot be answered by the SSH workflow.

### Low-resource runtime profile

The Compose file applies bounded runtime resources so one service cannot consume the entire 1 GB VPS:

| Service | Memory limit | CPU quota | Node heap / database setting |
| --- | ---: | ---: | --- |
| PostgreSQL | 256 MB | 0.35 CPU | `shared_buffers=64MB`, `work_mem=2MB`, `max_connections=30` |
| API | 256 MB | 0.50 CPU | Node old-space limit 176 MB |
| Jobs | 160 MB | 0.25 CPU | Node old-space limit 96 MB |
| Migration | 192 MB | 0.50 CPU | Node old-space limit 128 MB |
| Web/Caddy | 96 MB | 0.15 CPU | Caddy only |

The profile does not change application behavior or database schema. It does mean an abnormal memory spike can cause a container restart, so the VPS also uses approximately 2 GB swap, Docker log rotation, and a five-minute systemd resource check. The check records memory, swap and root-disk warnings in the systemd journal when available memory is at or below 10%, disk usage is at or above 80%, or swap is almost full.

## 2. DNS and external integrations

Create this DNS record:

```text
A ncumisbadminton.raiden121.work -> <LINODE_VPS_IPV4>
```

Do not publish an `AAAA` record unless the VPS has deliberately configured IPv6. Register this exact NCU Portal callback:

```text
https://ncumisbadminton.raiden121.work/api/v1/auth/portal/callback
```

Prepare Gmail SMTP credentials or an app password for the backend. Keep them in the VPS environment file only; never place them in frontend `VITE_*` variables, GitHub logs, Docker build args or this runbook.

## 3. Bootstrap the filesystem and systemd

From a checked-out repository on the VPS, run as root:

```bash
sudo DEPLOY_USER=deploy \
  VPS_APP_DIR=/opt/ncu-mis-badminton \
  bash deploy/scripts/bootstrap-vps.sh
```

The bootstrap creates:

```text
/opt/ncu-mis-badminton/
├── docker-compose.production.yml
├── .env.production.example
├── .env.production             # create manually; root-only, mode 0600
├── scripts/rollout.sh
├── scripts/run-job.sh
├── scripts/monitor-vps.sh
└── state/                      # current/previous image tags

/srv/ncu-mis-badminton/
├── postgres/                   # PostgreSQL data
└── caddy/{data,config}/        # certificates and Caddy state
```

Bootstrap installs the templated systemd job service, the three job timers and the resource monitor timer but does not write application secrets. After the first successful rollout, enable the timers:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now \
  ncu-mis-badminton-no-show.timer \
  ncu-mis-badminton-cleanup.timer \
  ncu-mis-badminton-email.timer \
  ncu-mis-badminton-monitor.timer
systemctl list-timers 'ncu-mis-badminton-*'
```

Inspect the resource monitor with:

```bash
sudo systemctl start ncu-mis-badminton-monitor.service
sudo journalctl -u ncu-mis-badminton-monitor.service --since "15 minutes ago"
```

## 4. Configure the root-only environment

Create the file without putting its contents in shell history:

```bash
sudo install -o root -g root -m 0600 /dev/null /opt/ncu-mis-badminton/.env.production
sudoedit /opt/ncu-mis-badminton/.env.production
```

Copy the variable names from `.env.production.example` and replace every placeholder. At minimum configure:

```text
APP_DOMAIN=ncumisbadminton.raiden121.work
IMAGE_REGISTRY=ghcr.io/<owner>/ncu-mis-badminton
IMAGE_TAG=<commit-sha>
POSTGRES_DB=badminton
POSTGRES_USER=badminton
POSTGRES_PASSWORD=<strong-password>
DATABASE_URL=postgresql://badminton:<url-encoded-password>@postgres:5432/badminton?schema=public
FRONTEND_URL=https://ncumisbadminton.raiden121.work
PORTAL_REDIRECT_URI=https://ncumisbadminton.raiden121.work/api/v1/auth/portal/callback
TRUST_PROXY_HOPS=1
SESSION_TOKEN_PEPPER=<unique-secret>
QR_TOKEN_PEPPER=<unique-secret>
PREMIUM_CODE_PEPPER=<unique-secret>
PORTAL_CLIENT_ID=<portal-client-id>
PORTAL_CLIENT_SECRET=<portal-client-secret>
GMAIL_SMTP_USER=<gmail-account>
GMAIL_SMTP_APP_PASSWORD=<gmail-app-password>
EMAIL_FROM=<sender-address>
INTERNAL_JOB_TOKEN=<unique-secret>
```

The database password in `POSTGRES_PASSWORD` and the URL-encoded password in `DATABASE_URL` must refer to the same value. Do not add `GCS_BUCKET_NAME`; the attachment capability is intentionally absent.

Configure a read-only GHCR pull credential outside GitHub Actions. For example, provide the token through a protected shell variable and log in on the VPS:

```bash
printf '%s' "$GHCR_READ_TOKEN" | sudo docker login ghcr.io \
  --username "$GHCR_READ_USER" \
  --password-stdin
```

The token should have only the package read permission needed by this VPS.

## 5. One-time PostgreSQL export/import

This is migration cutover work, not the ongoing backup feature. During a maintenance window:

1. Confirm the authenticated source `DATABASE_URL` points to the existing production database.
2. Export a protected custom-format dump:

   ```bash
   umask 077
   pg_dump --format=custom --no-owner "$SOURCE_DATABASE_URL" > /secure/migration/ncu-mis-badminton.dump
   ```

3. Start only PostgreSQL on the VPS and wait for its health check:

   ```bash
   cd /opt/ncu-mis-badminton
   sudo docker compose --env-file .env.production -f docker-compose.production.yml up -d postgres
   sudo docker compose --env-file .env.production -f docker-compose.production.yml ps postgres
   ```

4. Restore through the private Compose network. The archive is read from stdin, so PostgreSQL is never opened on a public port:

   ```bash
   cd /opt/ncu-mis-badminton
   cat /secure/migration/ncu-mis-badminton.dump | \
     sudo docker compose --env-file .env.production -f docker-compose.production.yml \
       exec -T postgres pg_restore --no-owner --dbname=badminton
   ```

5. Compare critical table counts and representative member, reservation, wallet, accounting, notification and audit records. Run Prisma migration verification before exposing the site.

## 6. Deploy with GitHub Actions or locally

Create a GitHub `production` environment with these variables/secrets:

```text
Variable: GHCR_IMAGE_REGISTRY=ghcr.io/<owner>/ncu-mis-badminton
Variable: VPS_HOST=<vps-hostname-or-ip>
Variable: VPS_USER=deploy
Variable: VPS_APP_DIR=/opt/ncu-mis-badminton
Secret: VPS_SSH_PRIVATE_KEY=<pinned-deployment-key>
Secret: VPS_KNOWN_HOSTS=<pinned-host-key-line>
```

Run `Deploy VPS` with the exact 40-character commit SHA. The workflow builds and pushes `api`, `migrate`, and `web` images, copies only the Compose file and rollout script, and invokes the root-authorized rollout. It never copies `.env.production` from GitHub.

For a controlled local rollout on the VPS:

```bash
sudo /opt/ncu-mis-badminton/scripts/rollout.sh <40-character-commit-sha>
```

The rollout records the previous image tag, pulls the immutable images, runs the migration service, starts `web`, `api` and `jobs`, and checks the local Caddy HTTPS route before recording the new current tag.

For an explicit migration-only operation, use the confirmation-gated `Migrate VPS` workflow with `confirm=MIGRATE` and the exact 40-character image commit SHA, or run:

```bash
sudo docker compose \
  --env-file /opt/ncu-mis-badminton/.env.production \
  -f /opt/ncu-mis-badminton/docker-compose.production.yml \
  run --rm migrate
```

## 7. Smoke checks and rollback

Verify the public HTTPS endpoint and public job isolation:

```bash
curl --fail --silent --show-error \
  https://ncumisbadminton.raiden121.work/api/v1/healthz

test "$(curl --silent --show-error \
  --output /tmp/ncu-public-job-response \
  --write-out '%{http_code}' \
  -X POST https://ncumisbadminton.raiden121.work/internal/jobs/no-show)" = "404"
```

Run the three jobs through loopback with the root-only token:

```bash
sudo /opt/ncu-mis-badminton/scripts/run-job.sh no-show
sudo /opt/ncu-mis-badminton/scripts/run-job.sh cleanup
sudo /opt/ncu-mis-badminton/scripts/run-job.sh email
```

Complete Portal login, `/api/v1/me`, reservation, QR check-in, wallet, notification and admin checks with production-safe test data. Inspect `docker compose logs` and `journalctl -u 'ncu-mis-badminton-job@*'` if a check fails.

If a new image fails health checks, the previous tag is recorded at `/opt/ncu-mis-badminton/state/previous-image-tag`. Roll back only after confirming the tag is non-empty:

```bash
previous_tag="$(sudo cat /opt/ncu-mis-badminton/state/previous-image-tag)"
test -n "$previous_tag"
sudo /opt/ncu-mis-badminton/scripts/rollout.sh "$previous_tag"
```

Database rollback is not automated. Do not run the retired Pulumi stack or delete external resources as part of this runbook; GCP shutdown remains a separate, explicitly approved action.
