#!/usr/bin/env bash
set -Eeuo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
compose_file="$repo_root/deploy/docker-compose.production.yml"
env_file="$repo_root/deploy/.env.production.example"

if [[ ! -f "$compose_file" ]]; then
  printf 'Missing production Compose file: %s\n' "$compose_file" >&2
  exit 1
fi
if [[ ! -f "$env_file" ]]; then
  printf 'Missing production environment example: %s\n' "$env_file" >&2
  exit 1
fi

rendered_config="$(mktemp)"
trap 'rm -f "$rendered_config"' EXIT

docker compose -f "$compose_file" --env-file "$env_file" config > "$rendered_config"

for service in postgres api jobs migrate web; do
  if ! grep -q "^  ${service}:$" "$rendered_config"; then
    printf 'Compose service is missing: %s\n' "$service" >&2
    exit 1
  fi
done

if ! grep -Fq '127.0.0.1:3001:3000' "$compose_file"; then
  printf 'Jobs service must bind exactly 127.0.0.1:3001:3000 in the source Compose file.\n' >&2
  exit 1
fi
if ! grep -Fq 'host_ip: 127.0.0.1' "$rendered_config" || ! grep -Fq 'published: "3001"' "$rendered_config"; then
  printf 'Rendered jobs service is not loopback-only on published port 3001.\n' >&2
  exit 1
fi

postgres_ports="$(awk '
  /^  postgres:/ { in_postgres=1; next }
  in_postgres && /^  [[:alnum:]_-]+:/ { exit }
  in_postgres && /^    ports:/ { print; exit }
' "$rendered_config")"
if [[ -n "$postgres_ports" ]]; then
  printf 'PostgreSQL must not publish a host port.\n' >&2
  exit 1
fi

if grep -Eq "published: [\"']?(3000|5432)[\"']?" "$rendered_config"; then
  printf 'Public API port 3000 and PostgreSQL port 5432 must not be published.\n' >&2
  exit 1
fi

printf 'Production Compose topology is valid.\n'
