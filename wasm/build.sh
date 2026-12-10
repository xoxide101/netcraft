#!/usr/bin/env bash
# Build the WBcraft WASM engine and copy the artifact into dist/.
#
# Requires rustup with the wasm32-unknown-unknown target. The toolchain is not
# vendored: install with `curl https://sh.rustup.rs -sSf | sh`.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
export PATH="$HOME/.cargo/bin:$PATH"

if ! command -v cargo >/dev/null 2>&1; then
  echo "cargo not found — install Rust first (https://rustup.rs)" >&2
  exit 1
fi

rustup target add wasm32-unknown-unknown >/dev/null 2>&1 || true

# Keep cargo's build output out of the app folder, so packaging never picks up
# tens of megabytes of intermediate files.
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$HOME/.cache/wbcraft-engine-target}"

cd "$here/engine"
cargo build --release --target wasm32-unknown-unknown
cp "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/wbcraft_engine.wasm" "$here/dist/wbcraft_engine.wasm"

bytes=$(wc -c < "$here/dist/wbcraft_engine.wasm")
echo "built wasm/dist/wbcraft_engine.wasm (${bytes} bytes)"
echo "test with: node wasm/test/smoke.mjs"
