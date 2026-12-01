#!/usr/bin/env bash
set -euo pipefail

project="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd -- "$project"
git pull --ff-only origin main

assets="$project/data/map-assets"
required=(maplibre-gl-csp.js maplibre-gl-csp-worker.js maplibre-gl.css pmtiles.js basemaps.js rtl.js khorasan-razavi.pmtiles)
map_ready=1
for file in "${required[@]}"; do
  [[ -s "$assets/$file" ]] || map_ready=0
done
[[ -d "$assets/fonts" && -d "$assets/sprites" && -d "$assets/licenses" ]] || map_ready=0
if [[ "$map_ready" == 0 ]]; then
  "$project/mansur" map install
fi

if ! systemctl cat mansur.service >/dev/null 2>&1; then
  "$project/scripts/install-service.sh"
else
  if [[ "$(id -u)" == 0 ]]; then
    systemctl restart mansur.service
    systemctl --no-pager --full status mansur.service
  else
    sudo systemctl restart mansur.service
    sudo systemctl --no-pager --full status mansur.service
  fi
fi
