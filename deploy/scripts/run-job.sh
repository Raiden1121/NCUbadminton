#!/usr/bin/env bash
set -Eeuo pipefail

if [[ $# -ne 1 ]]; then
  printf 'Usage: %s {no-show|cleanup|email}\n' "$0" >&2
  exit 2
fi

case "$1" in
  no-show|cleanup|email) job_name="$1" ;;
  *)
    printf 'Unknown job: %s\n' "$1" >&2
    exit 2
    ;;
esac

env_file="${NBU_ENV_FILE:-/opt/ncu-mis-badminton/.env.production}"
if [[ ! -r "$env_file" ]]; then
  printf 'Missing readable environment file: %s\n' "$env_file" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$env_file"
set +a
: "${INTERNAL_JOB_TOKEN:?INTERNAL_JOB_TOKEN is required}"

curl --fail --silent --show-error --max-time 30 \
  --request POST \
  --header "X-Internal-Job-Token: ${INTERNAL_JOB_TOKEN}" \
  --header 'Content-Type: application/json' \
  --data '{}' \
  "http://127.0.0.1:3001/internal/jobs/${job_name}"
