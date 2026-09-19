# GCP foundation and deployment

`infra/` contains the Pulumi Python infrastructure for the production-shaped
deployment. It keeps infrastructure provisioning separate from application
deployment:

- Firebase Hosting for the React frontend and the `/api/**` rewrite
- Cloud Run API service and a separate private jobs service
- Cloud SQL PostgreSQL 16 with a Cloud SQL Auth Proxy sidecar
- private/versioned Cloud Storage upload bucket
- Artifact Registry Docker repository
- Secret Manager containers and runtime IAM
- Cloud Tasks email queue
- Cloud Scheduler jobs for no-show, cleanup and email background work
- Cloud Monitoring 5xx alert

The stack has two modes:

- `deployServices=false`: creates foundation resources, including the Firebase
  Hosting site, but does not create Cloud Run revisions or Scheduler jobs. Use
  this explicitly for the first `pulumi up`.
- `deployServices=true` (or an unset value for backwards compatibility):
  requires the API image and runtime configuration, then creates the API/jobs
  services and Scheduler targets.

This split is intentional. Firebase Hosting does not have to be created
manually, and Pulumi can create the first Firebase site before the CI/CD
workflow tries to deploy frontend assets.

Production injects `SESSION_COOKIE_NAME=__session` into the API service. Firebase
Hosting only forwards that specially named cookie through a Cloud Run rewrite;
the application keeps CSRF validation in the request header and session store.

## 1. Select the Pulumi stack

Run these commands from the repository root after the Pulumi CLI and Python
dependencies have been installed:

```bash
cd infra
source .venv/bin/activate
pulumi stack select prod
pulumi config set gcp:project ncu-mis-badminton
pulumi config set gcpProject ncu-mis-badminton
pulumi config set gcpRegion asia-east1
pulumi config set firebaseSiteId ncu-mis-badminton
pulumi config set deployServices false
pulumi config set --secret dbPassword 'generate-and-store-a-strong-password'
```

`db-f1-micro` remains the low-cost default for development. PostgreSQL 16
defaults to Cloud SQL Enterprise Plus unless an edition is specified, while
`db-custom-*` tiers belong to Cloud SQL Enterprise. This stack explicitly
defaults to `ENTERPRISE` so the following production tier is valid:

```bash
pulumi config set sqlEdition ENTERPRISE
pulumi config set sqlTier db-custom-2-4096
```

That changes capacity and cost, so choose the tier according to the expected
traffic and budget.

## 2. Create the foundation

Preview first:

```bash
pulumi preview
```

Review that the preview includes Cloud SQL, Artifact Registry, Secret Manager,
Storage, Cloud Tasks, Monitoring and a Firebase Hosting site, but no API/jobs
Cloud Run services. Then apply it deliberately:

```bash
pulumi up
```

On a new GCP project, service activation can take a few minutes to propagate.
If the first update reports `SERVICE_DISABLED`, wait for the API enablement to
finish and run `pulumi up` again; Pulumi keeps resources that were already
created and retries the failed resources. The Pulumi program also declares an
explicit dependency on the API-activation resources to avoid racing them.

The identity used by Pulumi must be able to create a Firebase Hosting site.
At minimum, grant that identity `roles/firebasehosting.admin` on the project
before the first apply.

The stack also registers the GCP project with Firebase (`gcp.firebase.Project`,
the `addFirebase` call) before creating the Hosting site. Enabling
`firebase.googleapis.com` alone is not sufficient: on a project that has never
been added to Firebase, creating a Hosting site fails with a misleading
`403 The caller does not have permission`. Registering the project requires
`roles/firebase.admin` (or `roles/owner`) in addition to the Hosting role, and
is irreversible -- Firebase cannot later be removed from the project.

If the project was already added to Firebase through the console, Firebase may
have provisioned the default Hosting site (site ID equal to the project ID)
automatically. In that case import it instead of creating it:

```bash
firebase hosting:sites:list --project ncu-mis-badminton
pulumi import gcp:firebase/hostingSite:HostingSite hosting \
  projects/ncu-mis-badminton/sites/ncu-mis-badminton
```

After the apply completes, confirm the site exists:

```bash
firebase hosting:sites:list --project ncu-mis-badminton
pulumi stack output cloudSqlInstanceConnectionName
pulumi stack output artifactRegistryRepository
```

Do not run `firebase hosting:sites:create` for this stack. Pulumi owns the site
and a manually created site would need to be imported into the stack.

### Always refresh before applying

Use `pulumi up --refresh` on this stack, never a bare `pulumi up`:

```bash
pulumi up --refresh
```

The deploy workflow rolls new images onto the Cloud Run services, so the image
recorded in Pulumi's state goes stale as soon as CI deploys. The services carry
`ignoreChanges` on the image field, but that makes Pulumi reuse the value from
its own state -- not the value that is live -- so an un-refreshed apply silently
rewrites production back to whatever digest the state happens to hold. The
symptom is a diff that mentions only `scaling` while the running revision
changes underneath it.

A refresh pulls the live image into state first, and the apply then preserves
it. The `scaling` diff itself is a phantom: state and the live service hold the
same values, yet it is reported on every run, which is why every apply touches
these services and why the refresh matters.

## 3. Add Secret Manager versions

Pulumi creates the secret containers but intentionally does not store secret
values in the repository or in `Pulumi.*.yaml`. Add one version for each of
these secrets before enabling Cloud Run:

- `ncu-mis-badminton-session-token-pepper`
- `ncu-mis-badminton-qr-token-pepper`
- `ncu-mis-badminton-premium-code-pepper`
- `ncu-mis-badminton-portal-client-secret`
- `ncu-mis-badminton-database-url`
- `ncu-mis-badminton-internal-job-token`
- `ncu-mis-badminton-gmail-smtp-app-password`

Use a password manager or a local generator for random peppers and the internal
job token. Add values from a protected terminal, for example:

```bash
PROJECT_ID=ncu-mis-badminton
printf '%s' 'VALUE_FROM_PASSWORD_MANAGER' | \
  gcloud secrets versions add ncu-mis-badminton-session-token-pepper \
  --data-file=- --project "$PROJECT_ID"
```

Repeat the command with the appropriate secret ID. Never put those values in
GitHub variables, frontend `VITE_*` variables, Docker build arguments, or
logs.

`DATABASE_URL` must point to the Cloud SQL Auth Proxy inside Cloud Run, not to
the local Docker port:

```text
postgresql://badminton:<url-encoded-db-password>@127.0.0.1:5432/badminton?schema=public
```

The Cloud Run sidecar connects to Cloud SQL using the runtime service account;
the application container connects only to `127.0.0.1:5432`.

## 4. Push the first image

Cloud Run needs an image before the stack can be switched to
`deployServices=true`. The first image can be pushed manually from a machine
with Docker and Artifact Registry access:

```bash
cd ..
gcloud auth configure-docker asia-east1-docker.pkg.dev --quiet
docker build --platform linux/amd64 --provenance=false -f backend/Dockerfile \
  -t asia-east1-docker.pkg.dev/ncu-mis-badminton/ncu-mis-badminton/api:bootstrap .
docker push asia-east1-docker.pkg.dev/ncu-mis-badminton/ncu-mis-badminton/api:bootstrap
```

`--platform linux/amd64` is required. Cloud Run only runs amd64/linux images,
so a build on an Apple Silicon machine without this flag produces an arm64-only
image and Cloud Run rejects it with "Container manifest type
'application/vnd.oci.image.index.v1+json' must support amd64/linux".
`--provenance=false` keeps buildx from wrapping the single image in an index
with an extra attestation manifest.

The normal workflow later builds and pushes immutable commit-SHA tags. The
bootstrap tag only exists to let Pulumi create the initial Cloud Run services.

Set `apiImage` to the image **digest**, not to the `:bootstrap` tag:

```bash
pulumi config set apiImage \
  asia-east1-docker.pkg.dev/ncu-mis-badminton/ncu-mis-badminton/api@sha256:<digest>
```

Cloud Run only rolls a new revision when the service template changes. Because
`:bootstrap` is a mutable tag, re-pushing it leaves the Pulumi config string
identical, so Pulumi reports no diff on the image field, no revision is created,
and the update fails by re-reporting the previous broken revision's status. A
four-second `pulumi up` that fails on an unchanged revision name is the symptom.
Pinning the digest makes each rebuild a real change. Read the digest back with:

```bash
docker manifest inspect -v <image>:bootstrap | grep -m1 digest
```

## 5. Create the application services

Set the runtime configuration on the `prod` stack. These are configuration
values, not secret values; the corresponding secret values stay in Secret
Manager:

```bash
cd infra
pulumi config set deployServices true
pulumi config set apiImage asia-east1-docker.pkg.dev/ncu-mis-badminton/ncu-mis-badminton/api:bootstrap
pulumi config set apiBaseUrl https://ncu-mis-badminton.web.app
pulumi config set frontendUrl https://ncu-mis-badminton.web.app
pulumi config set portalClientId YOUR_NCU_PORTAL_CLIENT_ID
pulumi config set portalRedirectUri https://ncu-mis-badminton.web.app/api/v1/auth/portal/callback
pulumi config set gmailSmtpUser YOUR_GMAIL_ACCOUNT@gmail.com
pulumi config set gmailSmtpHost smtp.gmail.com
pulumi config set gmailSmtpPort 465
pulumi config set emailFrom YOUR_GMAIL_ACCOUNT@gmail.com
pulumi config set trustProxyHops 1
pulumi config set --secret internalJobToken 'use-the-same-value-added-to-Secret-Manager'
pulumi preview
pulumi up
```

The two Cloud Run services receive the same image with different
`SERVICE_MODE` values:

- `ncu-mis-badminton-api`: public ingress for Firebase Hosting rewrites,
  `SERVICE_MODE=api`, `allUsers` invoker.
- `ncu-mis-badminton-jobs`: internal ingress, `SERVICE_MODE=jobs`, Scheduler
  service account only.

Scheduler keeps Google OIDC in `Authorization` and sends the application token
in `X-Internal-Job-Token`. Both checks are required by the jobs service.

## 6. GitHub Actions CI/CD

The repository has three separate workflows:

- `validate.yml`: tests, typecheck, build, audit and Docker build on pushes/PRs.
- `deploy.yml`: manually deploys an image tag to both Cloud Run services, then
  applies the Firebase callback and `__session` cookie settings, builds and
  deploys Firebase Hosting, followed by a health-check rewrite.
- `migrate-production.yml`: manual, confirmation-gated Prisma migration through
  a temporary Cloud SQL Auth Proxy connection.

Use GitHub Actions Workload Identity Federation. Do not create or commit a
service-account JSON key.

Create a GitHub `production` environment and add these environment variables:

```text
GCP_PROJECT_ID=ncu-mis-badminton
GCP_REGION=asia-east1
GAR_REPOSITORY=ncu-mis-badminton
FIREBASE_SITE_ID=ncu-mis-badminton
FRONTEND_URL=https://ncu-mis-badminton.web.app
GCP_WORKLOAD_IDENTITY_PROVIDER=projects/209146958747/locations/global/workloadIdentityPools/github-actions/providers/github
GCP_DEPLOY_SERVICE_ACCOUNT=the-deploy-service-account-email
CLOUD_SQL_CONNECTION_NAME=the-value-from-pulumi-stack-output
GCP_MIGRATION_SERVICE_ACCOUNT=the-migration-service-account-email
```

The deploy service account needs only the permissions required to push to
Artifact Registry, deploy Cloud Run and deploy Firebase Hosting. The migration
service account should separately receive:

- `roles/cloudsql.client` on the project
- `roles/secretmanager.secretAccessor` on
  `ncu-mis-badminton-database-url`
- Workload Identity User access from the GitHub Actions principal

Before using the migration workflow, back up the affected production tables,
especially `public."Penalty"`, and review the pending migration list. Trigger it
manually with the input `MIGRATE`; it will refuse any other confirmation text.

The deploy workflow uses the immutable image tag supplied in its manual input.
Use the Git commit SHA as the tag, and deploy only after `validate.yml` passes.
The GitHub `production` environment can require an approval before either
deployment job runs.

## 7. Production smoke checks

After the first deployment, verify the Firebase frontend path:

```bash
curl --fail https://ncu-mis-badminton.web.app/api/v1/healthz
```

Then verify:

- Portal Single Sign-On and Return To Address both use the Firebase frontend
  origin and exactly match the registered Portal client URI.
- A normal login works through the Firebase frontend and returns to the
  Firebase frontend.
- Browser API requests use the Firebase rewrite; the jobs service is not a
  frontend target.
- Cloud Scheduler jobs complete without 401/403.
- Secret-backed environment variables are present on the active Cloud Run
  revisions.
- Cloud SQL backups and point-in-time recovery are enabled.

The repository does not automatically run `pulumi up`, add/commit/push Git
changes, or modify production data.
