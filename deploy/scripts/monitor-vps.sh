#!/usr/bin/env bash
set -Eeuo pipefail

memory_warning_percent=10
disk_warning_percent=80
swap_warning_percent=90

mem_total_kb="$(awk '/^MemTotal:/ {print $2}' /proc/meminfo)"
mem_available_kb="$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo)"
swap_total_kb="$(awk '/^SwapTotal:/ {print $2}' /proc/meminfo)"
swap_free_kb="$(awk '/^SwapFree:/ {print $2}' /proc/meminfo)"
disk_used_percent="$(df -P / | awk 'NR == 2 {gsub("%", "", $5); print $5}')"

if [[ -z "$mem_total_kb" || -z "$mem_available_kb" || -z "$disk_used_percent" ]]; then
  printf 'Unable to read VPS resource metrics.\n' >&2
  exit 1
fi

mem_available_percent=$((mem_available_kb * 100 / mem_total_kb))
swap_used_percent=0
if [[ "$swap_total_kb" -gt 0 ]]; then
  swap_used_kb=$((swap_total_kb - swap_free_kb))
  swap_used_percent=$((swap_used_kb * 100 / swap_total_kb))
fi

status=ok
warnings=()
if [[ "$mem_available_percent" -le "$memory_warning_percent" ]]; then
  status=warning
  warnings+=("memory_available=${mem_available_percent}%")
fi
if [[ "$disk_used_percent" -ge "$disk_warning_percent" ]]; then
  status=warning
  warnings+=("disk_used=${disk_used_percent}%")
fi
if [[ "$swap_total_kb" -eq 0 ]]; then
  status=warning
  warnings+=("swap=not-enabled")
elif [[ "$swap_used_percent" -ge "$swap_warning_percent" ]]; then
  status=warning
  warnings+=("swap_used=${swap_used_percent}%")
fi

metrics="memory_available=${mem_available_percent}% disk_used=${disk_used_percent}% swap_used=${swap_used_percent}% status=${status}"
printf '%s\n' "$metrics"

if [[ "$status" == warning ]]; then
  printf 'VPS resource warning: %s\n' "${warnings[*]}" >&2
  exit 1
fi
