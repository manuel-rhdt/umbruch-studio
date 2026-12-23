#!/usr/bin/env bash
# Downloads the WebAssembly build of umbruch into public/umbruch. It is enough for the tests and the command
# line; the preview of the page needs the build of scripts/build-viewer.sh, which adds `CpuViewer`.
#
# The newest release is installed by default; set UMBRUCH_VERSION
# (`UMBRUCH_VERSION=v0.5.4 scripts/fetch-umbruch.sh`) to pin one. To use a build of your own,
# run umbruch_wasm/build.sh in a checkout of umbruch and copy its pkg/ to public/umbruch (or set
# UMBRUCH_PKG=/path/to/umbruch/umbruch_wasm/pkg to have this script do that).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/public/umbruch"
REPO="manuel-rhdt/umbruch"

# version.json is what the page shows: which umbruch it runs, and where to read about it
write_version() { # label, path under the repository's page on GitHub
  printf '{"label":"%s","url":"https://github.com/%s%s"}\n' "$1" "$REPO" "$2" > "$OUT/version.json"
}

if [[ -n "${UMBRUCH_PKG:-}" ]]; then
  [[ -f "$UMBRUCH_PKG/umbruch_wasm_bg.wasm" ]] || { echo "no umbruch_wasm_bg.wasm in $UMBRUCH_PKG (run umbruch_wasm/build.sh)" >&2; exit 1; }
  rm -rf "$OUT"
  mkdir -p "$OUT"
  cp "$UMBRUCH_PKG"/umbruch_wasm.js "$UMBRUCH_PKG"/umbruch_wasm.d.ts "$UMBRUCH_PKG"/umbruch_wasm_bg.wasm "$OUT/"
  # the first word is what the deploy workflow reports as the umbruch version
  echo "${UMBRUCH_LABEL:-local} build $UMBRUCH_PKG" > "$OUT/.version"
  src="${UMBRUCH_SRC:-$UMBRUCH_PKG}"
  # a pkg/ inside a checkout of umbruch is described by git: v0.8.2, v0.8.2+3 (1a2b3c4) after a
  # release, or only the commit when the checkout has no tags
  if commit="$(git -C "$src" rev-parse HEAD 2>/dev/null)"; then
    label="$(git -C "$src" describe --tags --match 'v*' --always --abbrev=7)"
    if [[ "$label" =~ ^(.+)-([0-9]+)-g([0-9a-f]+)$ ]]; then
      label="${BASH_REMATCH[1]}+${BASH_REMATCH[2]} (${BASH_REMATCH[3]})"
    fi
    write_version "$label" "/commit/$commit"
  else
    write_version "local build" ""
  fi
  echo "umbruch from $UMBRUCH_PKG installed in $OUT ($(du -h "$OUT/umbruch_wasm_bg.wasm" | cut -f1))"
  exit 0
fi

# The tag of the newest release. `releases/latest` redirects to it, so the tag is in the Location
# header and no GitHub API call (rate limited without a token) is needed.
latest_version() {
  local location
  location="$(curl -fsSI -o /dev/null -w '%{redirect_url}' "https://github.com/$REPO/releases/latest")" || {
    echo "could not resolve the latest umbruch release" >&2
    return 1
  }
  if [[ ! "$location" =~ /tag/(v[^/]+)$ ]]; then
    echo "unexpected redirect \"$location\" for the latest umbruch release" >&2
    return 1
  fi
  echo "${BASH_REMATCH[1]}"
}

VERSION="${UMBRUCH_VERSION:-$(latest_version)}"
NAME="umbruch-wasm-$VERSION"
URL="https://github.com/$REPO/releases/download/$VERSION/$NAME.tar.gz"

# The checksum published with the release. It catches a corrupt or truncated download (and a
# resumed transfer that ended badly).
if ! SHA256="$(curl -fsSL --max-time 60 "$URL.sha256" | cut -d' ' -f1)"; then
  echo "could not download the checksum of $URL (does release $VERSION have a WebAssembly package?)" >&2
  exit 1
fi
if [[ ! "$SHA256" =~ ^[0-9a-f]{64}$ ]]; then
  echo "the checksum of $URL is malformed: \"$SHA256\"" >&2
  exit 1
fi

if [[ -f "$OUT/umbruch_wasm_bg.wasm" && -f "$OUT/version.json" && "$(cat "$OUT/.version" 2>/dev/null)" == "$VERSION $SHA256" ]]; then
  echo "umbruch $VERSION is already in $OUT"
  exit 0
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
archive="$work/$NAME.tar.gz"
checksum() { sha256sum "$archive" 2>/dev/null | cut -d' ' -f1; }

# Some connections drop large downloads, so an interrupted transfer is resumed (-C -) rather than restarted.
for _ in $(seq 1 40); do
  [[ "$(checksum)" == "$SHA256" ]] && break
  if curl -fsSL --max-time 120 -C - -o "$archive" "$URL" 2>/dev/null && [[ "$(checksum)" != "$SHA256" ]]; then
    echo "checksum mismatch, downloading again" >&2
    rm -f "$archive"
  fi
done
if [[ "$(checksum)" != "$SHA256" ]]; then
  echo "could not download $URL with the expected checksum" >&2
  exit 1
fi

tar xzf "$archive" -C "$work"
rm -rf "$OUT"
mkdir -p "$OUT"
cp "$work/$NAME"/umbruch_wasm.js "$work/$NAME"/umbruch_wasm.d.ts "$work/$NAME"/umbruch_wasm_bg.wasm "$work/$NAME"/LICENSE* "$OUT/"
echo "$VERSION $SHA256" > "$OUT/.version"
write_version "$VERSION" "/releases/tag/$VERSION"
echo "umbruch $VERSION installed in $OUT ($(du -h "$OUT/umbruch_wasm_bg.wasm" | cut -f1))"
