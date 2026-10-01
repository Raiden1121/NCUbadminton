#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  printf 'bootstrap-vps.sh must run as root.\n' >&2
  exit 1
fi

app_dir="${VPS_APP_DIR:-/opt/ncu-mis-badminton}"
data_dir="/srv/ncu-mis-badminton"
deploy_user="${DEPLOY_USER:-deploy}"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd "$script_dir/../.." && pwd)"
deploy_group="$(id -gn "$deploy_user")"

install -d -o root -g "$deploy_group" -m 0750 "$app_dir" "$app_dir/scripts" "$app_dir/state"
install -d -o root -g root -m 0700 "$data_dir/postgres" "$data_dir/caddy" "$data_dir/caddy/data" "$data_dir/caddy/config"

install -o root -g "$deploy_group" -m 0640 \
  "$repo_root/deploy/docker-compose.production.yml" \
  "$app_dir/docker-compose.production.yml"
install -o root -g "$deploy_group" -m 0640 \
  "$repo_root/deploy/.env.production.example" \
  "$app_dir/.env.production.example"
install -o root -g "$deploy_group" -m 0750 \
  "$repo_root/deploy/scripts/rollout.sh" \
  "$app_dir/scripts/rollout.sh"
install -o root -g root -m 0750 \
  "$repo_root/deploy/scripts/run-job.sh" \
  "$app_dir/scripts/run-job.sh"
install -o root -g root -m 0750 \
  "$repo_root/deploy/scripts/monitor-vps.sh" \
  "$app_dir/scripts/monitor-vps.sh"

for unit in "$repo_root"/deploy/systemd/*.service "$repo_root"/deploy/systemd/*.timer; do
  install -o root -g root -m 0644 "$unit" "/etc/systemd/system/$(basename "$unit")"
done

systemctl daemon-reload
systemctl enable \
  ncu-mis-badminton-no-show.timer \
  ncu-mis-badminton-cleanup.timer \
  ncu-mis-badminton-email.timer \
  ncu-mis-badminton-monitor.timer

printf 'VPS runtime assets installed under %s.\n' "$app_dir"
printf 'Create the root-only environment file at %s/.env.production before rollout.\n' "$app_dir"
