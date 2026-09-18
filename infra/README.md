# GCP foundation

`infra/` contains the Pulumi Python foundation for the modular monolith. It provisions the low-idle-cost building blocks only:

- Firebase Hosting site
- Cloud Run API service with scale-to-zero
- private Cloud Run jobs service using the same image with `SERVICE_MODE=jobs`
- Cloud SQL PostgreSQL 16 with backups, point-in-time recovery and a Cloud SQL Auth Proxy sidecar for Cloud Run
- private/versioned Cloud Storage upload bucket
- Artifact Registry Docker repository
- Secret Manager resources, Cloud Run secret-backed environment variables and runtime IAM
- Cloud Tasks email queue
- Cloud Scheduler no-show and expired-session/competition cleanup triggers targeting the private jobs service
- Cloud Monitoring 5xx alert

No stack is selected, previewed, or deployed by repository scripts. Before a first deploy:

```bash
cd infra
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
pulumi stack init dev
pulumi config set gcp:project YOUR_PROJECT_ID
pulumi config set gcpProject YOUR_PROJECT_ID
pulumi config set gcpRegion asia-east1
pulumi config set firebaseSiteId YOUR_FIREBASE_SITE_ID
pulumi config set apiImage asia-east1-docker.pkg.dev/YOUR_PROJECT/ncu-mis-badminton/api:TAG
pulumi config set apiBaseUrl https://YOUR_API_HOST
pulumi config set frontendUrl https://YOUR_FRONTEND_HOST
pulumi config set portalClientId YOUR_NCU_PORTAL_CLIENT_ID
pulumi config set gmailSmtpUser YOUR_GMAIL_ACCOUNT@gmail.com
pulumi config set gmailSmtpHost smtp.gmail.com
pulumi config set gmailSmtpPort 465
pulumi config set emailFrom YOUR_GMAIL_ACCOUNT@gmail.com
pulumi config set trustProxyHops 1
pulumi config set --secret dbPassword 'use-a-password-manager-generated-value'
pulumi config set --secret gmailSmtpAppPassword 'your-16-character-gmail-app-password'
pulumi config set --secret internalJobToken 'use-a-long-random-scheduler-token'
pulumi preview
```

Cloud Run reads the following values from same-project Secret Manager secrets:

- `ncu-mis-badminton-database-url`
- `ncu-mis-badminton-session-token-pepper`
- `ncu-mis-badminton-qr-token-pepper`
- `ncu-mis-badminton-premium-code-pepper`
- `ncu-mis-badminton-portal-client-secret`
- `ncu-mis-badminton-internal-job-token`
- `ncu-mis-badminton-gmail-smtp-app-password`

Create a version for each secret through the approved deployment secret flow before the first Cloud Run revision becomes ready. The `DATABASE_URL` version should point Prisma at the proxy inside the service, for example `postgresql://badminton:<url-encoded-password>@127.0.0.1:5432/badminton?schema=public`. Keep values out of `Pulumi.*.yaml`, Docker build args, frontend variables and logs. Scheduler sends the shared token in `X-Internal-Job-Token`; its OIDC identity remains in `Authorization` and is enforced by Cloud Run IAM. Both values must be configured for the same deployment.

The public service keeps the Firebase Hosting rewrite and `allUsers` invoker. The jobs service is internal-only and grants `roles/run.invoker` only to the Scheduler service account; it is not a public frontend target.
