#!/usr/bin/env bash
set -euo pipefail

project="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
service_name="mansur"
unit_file="/etc/systemd/system/${service_name}.service"
environment_file="/etc/mansur/mansur.env"
db_path="${MANSUR_DB:-${HOME}/.local/share/mansur/units.sqlite3}"
host="${MANSUR_HOST:-127.0.0.1}"
port="${MANSUR_PORT:-45678}"
base_path="${MANSUR_BASE_PATH-/mansur}"
insecure_http="${MANSUR_INSECURE_HTTP:-0}"
run_user="$(id -un)"
run_group="$(id -gn)"

as_root() {
  if [[ "$(id -u)" == 0 ]]; then "$@"; else sudo "$@"; fi
}

if ! command -v systemctl >/dev/null 2>&1; then
  printf '%s\n' 'systemd/systemctl is not available on this host.' >&2
  exit 1
fi
if [[ "$project" == *$'\n'* || "$db_path" == *$'\n'* ]]; then
  printf '%s\n' 'Project and database paths must not contain newlines.' >&2
  exit 1
fi
if [[ "$project" == *' '* || ! "$host" =~ ^[A-Za-z0-9_.:-]+$ || ! "$port" =~ ^[0-9]+$ || "$port" -lt 1 || "$port" -gt 65535 ]]; then
  printf '%s\n' 'Invalid service path, host or port.' >&2
  exit 1
fi
if [[ -n "$base_path" && ! "$base_path" =~ ^(/[A-Za-z0-9._~-]+)*$ ]]; then
  printf '%s\n' 'MANSUR_BASE_PATH must be empty or a simple URL path such as /mansur.' >&2
  exit 1
fi

if command -v ss >/dev/null 2>&1; then
  listener_pids="$(ss -ltnp "sport = :$port" 2>/dev/null | sed -n 's/.*pid=\([0-9][0-9]*\).*/\1/p' | sort -u)"
  while IFS= read -r pid; do
    [[ -n "$pid" ]] || continue
    process_dir="$(readlink -f "/proc/$pid/cwd" 2>/dev/null || true)"
    process_args="$(tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null || true)"
    if [[ "$process_dir" == "$project" && "$process_args" == *mansur-web* ]]; then
      kill -TERM "$pid"
      for _ in {1..20}; do
        kill -0 "$pid" 2>/dev/null || break
        sleep 0.5
      done
      if kill -0 "$pid" 2>/dev/null; then
        printf 'Mansur process %s did not stop cleanly. Stop it and rerun.\n' "$pid" >&2
        exit 1
      fi
    else
      printf 'Port 45678 is occupied by another process (PID %s); refusing to stop it.\n' "$pid" >&2
      exit 1
    fi
  done <<< "$listener_pids"
fi

mkdir -p -- "$(dirname -- "$db_path")"
as_root install -d -m 0755 /etc/mansur
python3 - "$environment_file" "$db_path" "$project" <<'PY' | as_root tee /etc/mansur/mansur.env >/dev/null
import sys
def quote(value):
    return '"' + value.replace('\\', '\\\\').replace('"', '\\"') + '"'
print('MANSUR_DB=' + quote(sys.argv[2]))
print('MANSUR_MAP_DIR=' + quote(sys.argv[3] + '/data/map-assets'))
PY
as_root chmod 0644 "$environment_file"

exec_start="/usr/bin/python3 $project/mansur-web --host $host --port $port"
if [[ -n "$base_path" ]]; then exec_start+=" --base-path $base_path"; fi
if [[ "$insecure_http" == "1" ]]; then exec_start+=" --insecure-http"; fi

cat <<EOF | as_root tee "$unit_file" >/dev/null
[Unit]
Description=Mansur crane fleet dashboard
After=network.target

[Service]
Type=simple
User=$run_user
Group=$run_group
WorkingDirectory=$project
EnvironmentFile=$environment_file
ExecStart=$exec_start
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF

as_root systemctl daemon-reload
as_root systemctl enable "$service_name"
as_root systemctl restart "$service_name"
as_root systemctl --no-pager --full status "$service_name"
