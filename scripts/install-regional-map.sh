#!/usr/bin/env bash
set -euo pipefail
project="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
destination="${MANSUR_MAP_DIR:-$project/data/map-assets}"
mkdir -p -- "$destination"
staging="$(mktemp -d "$destination/.prepare.XXXXXXXX")"
trap 'rm -rf -- "$staging"' EXIT
download() { curl --fail --location --silent --show-error --retry 2 --connect-timeout 15 "$@"; }

npm pack --silent --pack-destination "$staging" \
  maplibre-gl@5.24.0 pmtiles@4.4.0 @protomaps/basemaps@5.7.2 @mapbox/mapbox-gl-rtl-text@0.3.0
mkdir -p "$staging/public/licenses"
extract() { tar -xOf "$staging/$1" "package/$2" > "$staging/public/$3"; }
for asset in maplibre-gl-csp.js maplibre-gl-csp-worker.js maplibre-gl.css; do
  extract maplibre-gl-5.24.0.tgz "dist/$asset" "$asset"
done
extract maplibre-gl-5.24.0.tgz LICENSE.txt licenses/maplibre.txt
extract pmtiles-4.4.0.tgz dist/pmtiles.js pmtiles.js
extract protomaps-basemaps-5.7.2.tgz dist/basemaps.js basemaps.js
extract mapbox-mapbox-gl-rtl-text-0.3.0.tgz dist/mapbox-gl-rtl-text.js rtl.js
extract mapbox-mapbox-gl-rtl-text-0.3.0.tgz LICENSE.md licenses/rtl.md

download 'https://codeload.github.com/protomaps/basemaps-assets/tar.gz/refs/heads/main' -o "$staging/assets.tgz"
mkdir "$staging/assets"
tar -xzf "$staging/assets.tgz" --strip-components=1 -C "$staging/assets"
cp -R "$staging/assets/fonts" "$staging/assets/sprites" "$staging/public/"
find "$staging/assets" -maxdepth 1 -iname 'license*' -exec cp '{}' "$staging/public/licenses/" \;

if [[ ! -s "$destination/khorasan-razavi.pmtiles" || -n "${1:-}" || "${2:-}" == refresh ]]; then
  if command -v pmtiles >/dev/null; then
    tile_tool="$(command -v pmtiles)"
  else
    case "$(uname -m)" in
      x86_64) arch=x86_64 ;;
      aarch64|arm64) arch=arm64 ;;
      *) printf '%s\n' 'Install pmtiles for this architecture and rerun.' >&2; exit 1 ;;
    esac
    download "https://github.com/protomaps/go-pmtiles/releases/download/v1.31.2/go-pmtiles_1.31.2_Linux_${arch}.tar.gz" -o "$staging/tool.tgz"
    tar -xzf "$staging/tool.tgz" -C "$staging" pmtiles
    tile_tool="$staging/pmtiles"
  fi
  source="${1:-}"
  if [[ -z "$source" ]]; then
    for days in 0 1 2 3 4 5 6; do
      candidate="https://build.protomaps.com/$(date -u -d "$days days ago" +%Y%m%d).pmtiles"
      if download --max-time 20 --range 0-126 --max-filesize 127 "$candidate" -o "$staging/header" 2>/dev/null &&
        [[ "$(head -c 7 "$staging/header")" == PMTiles ]]; then
        source="$candidate"
        break
      fi
    done
  fi
  if [[ -z "$source" ]]; then
    printf '%s\n' 'No recent Protomaps build reachable. Supply --source with a Protomaps PMTiles URL or local archive.' >&2
    exit 1
  fi
  "$tile_tool" extract "$source" "$staging/public/khorasan-razavi.pmtiles" --bbox=55,32,62,38.5 --maxzoom=15 --download-threads=4
  "$tile_tool" verify "$staging/public/khorasan-razavi.pmtiles"
fi

cp -R "$staging/public/fonts" "$staging/public/sprites" "$staging/public/licenses" "$destination/"
for asset in maplibre-gl-csp.js maplibre-gl-csp-worker.js maplibre-gl.css pmtiles.js basemaps.js rtl.js khorasan-razavi.pmtiles; do
  if [[ -f "$staging/public/$asset" ]]; then mv -f -- "$staging/public/$asset" "$destination/$asset"; fi
done
du -h "$destination/khorasan-razavi.pmtiles"
