#!/usr/bin/env bash
# Builds the renderer of the page (viewer/) against a checkout of umbruch and installs it in public/umbruch:
#
#   scripts/build-viewer.sh /path/to/umbruch [arguments for cargo build, such as --features embedded-fonts]
#
# umbruch is not changed. The build has the versions of its Cargo.lock, and WebAssembly SIMD, which makes
# painting two to three times as fast (every browser has had it since Safari 16.4, March 2023).
# Needs the wasm32 target and the wasm-bindgen CLI of the version that umbruch pins:
#
#   rustup target add wasm32-unknown-unknown
#   cargo install wasm-bindgen-cli --version <the version in umbruch_wasm/Cargo.toml> --locked
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[[ $# -ge 1 && -f "$1/umbruch_wasm/Cargo.toml" ]] || { echo "usage: $0 /path/to/umbruch [cargo arguments]" >&2; exit 1; }
SRC="$(cd "$1" && pwd)"
shift

version="$(sed -n 's/^wasm-bindgen = "=\(.*\)"/\1/p' "$SRC/umbruch_wasm/Cargo.toml")"
if [[ "$(wasm-bindgen --version 2>/dev/null | cut -d' ' -f2)" != "$version" ]]; then
  echo "wasm-bindgen $version is needed: cargo install wasm-bindgen-cli --version $version --locked" >&2
  exit 1
fi

cd "$ROOT/viewer"
ln -sfn "$SRC" umbruch
cp "$SRC/Cargo.lock" Cargo.lock
RUSTFLAGS="${RUSTFLAGS:-} -C target-feature=+simd128" cargo build --release --target wasm32-unknown-unknown "$@"
rm -rf pkg
wasm-bindgen --target web --out-dir pkg --out-name umbruch_wasm \
  "${CARGO_TARGET_DIR:-target}/wasm32-unknown-unknown/release/studio_viewer.wasm"
UMBRUCH_PKG="$ROOT/viewer/pkg" UMBRUCH_SRC="$SRC" "$ROOT/scripts/fetch-umbruch.sh"
