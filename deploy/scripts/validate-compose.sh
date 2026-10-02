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

service_block_contains() {
  local service="$1"
  local expected="$2"

  awk -v service="$service" -v expected="$expected" '
    $0 == "  " service ":" { in_service=1; next }
    in_service && /^  [[:alnum:]_-]+:/ { exit found ? 0 : 1 }
    in_service && index($0, expected) { found=1 }
    END { exit found ? 0 : 1 }
  ' "$compose_file"
}

service_network_contains() {
  local service="$1"
  local network="$2"
  local config_file="$3"

  awk -v service="$service" -v network="$network" '
    $0 == "  " service ":" { in_service=1; next }
    in_service && /^  [[:alnum:]_-]+:/ { exit found ? 0 : 1 }
    in_service && /^    networks:/ { in_networks=1; next }
    in_service && in_networks && /^    [[:alnum:]_-]+:/ { in_networks=0 }
    in_service && in_networks && index($0, "      " network ":") == 1 { found=1 }
    END { exit found ? 0 : 1 }
  ' "$config_file"
}

network_block_contains() {
  local network="$1"
  local expected="$2"
  local config_file="$3"

  awk -v network="$network" -v expected="$expected" '
    $0 == "networks:" { in_networks=1; next }
    in_networks && $0 == "  " network ":" { in_network=1; next }
    in_networks && in_network && /^  [[:alnum:]_-]+:/ { exit found ? 0 : 1 }
    in_networks && in_network && index($0, expected) { found=1 }
    END { exit found ? 0 : 1 }
  ' "$config_file"
}

for network in internal jobs-egress; do
  if ! service_network_contains jobs "$network" "$rendered_config"; then
    printf 'Jobs service must be attached to the %s network.\n' "$network" >&2
    exit 1
  fi
done
if service_network_contains postgres jobs-egress "$rendered_config"; then
  printf 'PostgreSQL must remain isolated from the jobs egress network.\n' >&2
  exit 1
fi
if ! network_block_contains jobs-egress 'driver: bridge' "$rendered_config" || \
  ! network_block_contains jobs-egress 'internal: false' "$compose_file"; then
  printf 'The jobs egress network must be a non-internal bridge.\n' >&2
  exit 1
fi

for expectation in \
  'postgres|mem_limit: 256m' \
  'postgres|shared_buffers=64MB' \
  'postgres|max_connections=30' \
  'api|mem_limit: 256m' \
  'api|NODE_OPTIONS: ${API_NODE_OPTIONS:---max-old-space-size=176}' \
  'jobs|mem_limit: 160m' \
  'jobs|NODE_OPTIONS: ${JOBS_NODE_OPTIONS:---max-old-space-size=96}' \
  'migrate|mem_limit: 192m' \
  'web|mem_limit: 96m'; do
  service="${expectation%%|*}"
  expected="${expectation#*|}"
  if ! service_block_contains "$service" "$expected"; then
    printf '%s is missing low-resource setting: %s\n' "$service" "$expected" >&2
    exit 1
  fi
done

for required_file in \
  "$repo_root/deploy/scripts/monitor-vps.sh" \
  "$repo_root/deploy/systemd/ncu-mis-badminton-monitor.service" \
  "$repo_root/deploy/systemd/ncu-mis-badminton-monitor.timer"; do
  if [[ ! -f "$required_file" ]]; then
    printf 'Missing VPS resource monitor asset: %s\n' "$required_file" >&2
    exit 1
  fi
done

bash -n "$repo_root/deploy/scripts/monitor-vps.sh"

printf 'Production Compose topology is valid.\n'
