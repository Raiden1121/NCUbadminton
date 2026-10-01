# Retired infrastructure history

`infra/` contains the previous Pulumi infrastructure implementation. It is retained as migration history only and is retired for the current production runtime.

Do not run `pulumi preview`, `pulumi up`, `pulumi destroy`, or any old GCP/Firebase deployment workflow for the Linode migration. Running the old stack can recreate retired resources or change external production state.

## Current deployment authority

The active production architecture is one Linode VPS:

- Caddy serves `https://ncumisbadminton.raiden121.work` and proxies `/api/*`.
- Docker Compose runs the web, API, jobs and PostgreSQL services.
- systemd timers invoke internal jobs through `127.0.0.1:3001`.
- GitHub Actions builds immutable images, stores them in GHCR and deploys over pinned SSH.

Follow [../deploy/README.md](../deploy/README.md) for provisioning, bootstrap, migration, rollout and smoke checks. Any future infrastructure-as-code replacement requires a separate design and explicit approval; it is not implied by this repository directory.
