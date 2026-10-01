#!/usr/bin/env bash
set -Eeuo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
active_docs=(
  "$repo_root/README.md"
  "$repo_root/doc/architecture.md"
  "$repo_root/deploy/README.md"
)
required_terms=(
  'ncumisbadminton.raiden121.work'
  'docker compose'
  'Caddy'
  'GHCR'
  'systemd'
  'VPS'
)

for document in "${active_docs[@]}"; do
  if [[ ! -f "$document" ]]; then
    printf 'Missing active deployment document: %s\n' "$document" >&2
    exit 1
  fi
  for term in "${required_terms[@]}"; do
    if ! grep -Fqi "$term" "$document"; then
      printf '%s is missing required term: %s\n' "$document" "$term" >&2
      exit 1
    fi
  done
done

if rg -n -i 'firebase hosting|firebase-tools|gcloud|cloud run|cloud scheduler|deploy\.yml|migrate-production\.yml' "${active_docs[@]}"; then
  printf 'Active documents contain retired GCP deployment instructions.\n' >&2
  exit 1
fi

retired_note="$repo_root/infra/README.md"
if ! rg -n -i 'retired|must not be run|do not run' "$retired_note"; then
  printf '%s must explicitly mark the Pulumi stack retired and not for this deployment.\n' "$retired_note" >&2
  exit 1
fi

printf 'Active deployment documentation is consistent with the Linode VPS runtime.\n'
