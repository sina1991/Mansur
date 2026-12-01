#!/usr/bin/env bash
set -euo pipefail

if [[ "$(id -u)" != 0 ]]; then
  printf '%s\n' 'Run this installer as root: curl -fsSL https://raw.githubusercontent.com/sina1991/Mansur/main/install.sh | sudo bash' >&2
  exit 1
fi
if [[ ! -r /etc/os-release ]] || ! . /etc/os-release || [[ "${ID:-}" != ubuntu && "${ID_LIKE:-}" != *ubuntu* && "${ID:-}" != debian ]]; then
  printf '%s\n' 'This installer currently supports Ubuntu and Debian.' >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git python3 tar iproute2

install_dir="${MANSUR_INSTALL_DIR:-/opt/mansur}"
repository="https://github.com/sina1991/Mansur.git"
if [[ -d "$install_dir/.git" ]]; then
  current_remote="$(git -C "$install_dir" remote get-url origin)"
  if [[ "$current_remote" != "$repository" && "$current_remote" != "git@github.com:sina1991/Mansur.git" ]]; then
    printf 'Refusing to update unrelated repository at %s\n' "$install_dir" >&2
    exit 1
  fi
  git -C "$install_dir" pull --ff-only origin main
elif [[ -d "$install_dir" && -n "$(find "$install_dir" -mindepth 1 -maxdepth 1 -print -quit)" ]]; then
  printf 'Install path already exists and is not a Mansur checkout: %s\n' "$install_dir" >&2
  exit 1
else
  mkdir -p "$(dirname "$install_dir")"
  git clone --depth 1 --branch main "$repository" "$install_dir"
fi

export MANSUR_DB="${MANSUR_DB:-/var/lib/mansur/pilot.sqlite3}"
export MANSUR_MAP_DIR="${MANSUR_MAP_DIR:-$install_dir/data/map-assets}"
export MANSUR_HOST="${MANSUR_HOST:-0.0.0.0}"
export MANSUR_PORT="${MANSUR_PORT:-45678}"
export MANSUR_BASE_PATH="${MANSUR_BASE_PATH-}"
export MANSUR_INSECURE_HTTP="${MANSUR_INSECURE_HTTP:-1}"

mkdir -p "$(dirname "$MANSUR_DB")"
cd "$install_dir"
./mansur map install
./mansur service install

if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q '^Status: active'; then
  ufw allow "$MANSUR_PORT/tcp" comment 'Mansur pilot dashboard'
fi

printf '\n%s\n' 'Mansur pilot installation completed.'
printf 'Database: %s\n' "$MANSUR_DB"
printf 'Listen: %s:%s\n' "$MANSUR_HOST" "$MANSUR_PORT"
printf 'Open the dashboard at http://SERVER_IP:%s/\n' "$MANSUR_PORT"
printf '%s\n' 'Create the first account to receive the administrator role.'
printf '%s\n' 'Pilot login uses plain HTTP; register only from a trusted company network before sharing the URL.'
