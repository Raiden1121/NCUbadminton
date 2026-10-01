#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  printf 'rollout.sh must run as root so the production environment file remains protected.\n' >&2
  exit 1
fi
if [[ $# -ne 1 ]]; then
  printf 'Usage: %s <image-tag>\n' "$0" >&2
  exit 2
fi

image_tag="$1"
if [[ ! "$image_tag" =~ ^[A-Za-z0-9._-]+$ ]]; then
  printf 'Image tag contains unsupported characters: %s\n' "$image_tag" >&2
  exit 2
fi

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
app_dir="$(cd "$script_dir/.." && pwd)"
compose_file="$app_dir/docker-compose.production.yml"
env_file="$app_dir/.env.production"
state_dir="$app_dir/state"
current_tag_file="$state_dir/current-image-tag"
previous_tag_file="$state_dir/previous-image-tag"

[[ -f "$compose_file" ]] || { printf 'Missing Compose file: %s\n' "$compose_file" >&2; exit 1; }
[[ -r "$env_file" ]] || { printf 'Missing readable environment file: %s\n' "$env_file" >&2; exit 1; }

set -a
# shellcheck disable=SC1090
source "$env_file"
set +a
: "${IMAGE_REGISTRY:?IMAGE_REGISTRY is required}"
: "${APP_DOMAIN:?APP_DOMAIN is required}"
export IMAGE_TAG="$image_tag"

install -d -o root -g root -m 0700 "$state_dir"
previous_tag=""
if [[ -f "$current_tag_file" ]]; then
  previous_tag="$(<"$current_tag_file")"
fi
printf '%s\n' "$previous_tag" > "$previous_tag_file"
chmod 0600 "$previous_tag_file"

compose() {
  docker compose -f "$compose_file" --env-file "$env_file" "$@"
}

compose pull api jobs migrate web
compose run --rm migrate
compose up -d api jobs web

health_url="https://${APP_DOMAIN}/api/v1/healthz"
for attempt in $(seq 1 30); do
  if curl --fail --silent --show-error --insecure --max-time 10 \
    --resolve "${APP_DOMAIN}:443:127.0.0.1" "$health_url" >/dev/null; then
    printf '%s\n' "$image_tag" > "$current_tag_file"
    chmod 0600 "$current_tag_file"
    printf 'Rollout %s is healthy. Previous image tag: %s\n' "$image_tag" "${previous_tag:-none}"
    exit 0
  fi
  if [[ "$attempt" -lt 30 ]]; then sleep 2; fi
done

printf 'Rollout %s did not pass the local HTTPS health check. Previous image tag remains: %s\n' "$image_tag" "${previous_tag:-none}" >&2
compose ps >&2 || true
exit 1
