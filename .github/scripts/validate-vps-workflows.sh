#!/usr/bin/env bash
set -Eeuo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
deploy_workflow="$repo_root/.github/workflows/deploy-vps.yml"
migrate_workflow="$repo_root/.github/workflows/migrate-vps.yml"

for workflow in "$deploy_workflow" "$migrate_workflow"; do
  if [[ ! -f "$workflow" ]]; then
    printf 'Missing VPS workflow: %s\n' "$workflow" >&2
    exit 1
  fi
done

if ! grep -Fq 'environment: production' "$deploy_workflow"; then
  printf 'VPS deployment must require the production environment.\n' >&2
  exit 1
fi
if ! grep -Fq 'packages: write' "$deploy_workflow"; then
  printf 'VPS deployment must have GHCR packages: write permission.\n' >&2
  exit 1
fi
if ! grep -Eq '(^|[[:space:]])ssh([[:space:]]|$)' "$deploy_workflow" || ! grep -Eq '(^|[[:space:]])scp([[:space:]]|$)' "$deploy_workflow"; then
  printf 'VPS deployment must use native ssh and scp commands.\n' >&2
  exit 1
fi
if ! grep -Fq 'https://ncumisbadminton.raiden121.work/api/v1/healthz' "$deploy_workflow"; then
  printf 'VPS deployment must verify the production health URL.\n' >&2
  exit 1
fi
if ! grep -Fq 'image_tag:' "$migrate_workflow" || ! grep -Fq 'IMAGE_TAG' "$migrate_workflow"; then
  printf 'VPS migration must select and pass an explicit image tag.\n' >&2
  exit 1
fi
if ! grep -Fq "status=\\\$?" "$deploy_workflow" || ! grep -Fq "exit \\\$status" "$deploy_workflow"; then
  printf 'VPS deployment must preserve rollout failures after remote cleanup.\n' >&2
  exit 1
fi

for variable in VPS_HOST VPS_USER VPS_SSH_PRIVATE_KEY VPS_KNOWN_HOSTS VPS_APP_DIR; do
  if ! grep -Fq "$variable" "$deploy_workflow"; then
    printf 'VPS deployment is missing variable: %s\n' "$variable" >&2
    exit 1
  fi
done

if rg -n -i 'google-github-actions|gcloud|firebase-tools|cloud run|cloud sql|firebase hosting' "$deploy_workflow" "$migrate_workflow"; then
  printf 'VPS workflows must not contain GCP or Firebase deployment dependencies.\n' >&2
  exit 1
fi

printf 'VPS workflow contracts are valid.\n'
