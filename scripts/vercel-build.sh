#!/usr/bin/env bash
# Build command used by Vercel (see vercel.json); also works locally.
#
# 1. Rebuild the C++ API binary from source when a compiler is available, so
#    that changes to the C++ filters deploy automatically. Otherwise the
#    committed static binary bin/chromalab-linux-x64 is deployed as-is.
# 2. Rebuild the WebAssembly engine when Emscripten is available. Otherwise
#    the committed public/engine/ build (if any) is deployed.
# 3. Build the frontend.
set -uo pipefail
cd "$(dirname "$0")/.."

if [ "$(uname -s)" = "Linux" ] && [ "$(uname -m)" = "x86_64" ] \
   && command -v g++ >/dev/null 2>&1 && command -v make >/dev/null 2>&1; then
  echo "▸ Compiling the C++ engine for the API with g++ $(g++ -dumpversion)…"
  BUILD_DIR="$(mktemp -d)"
  if make -C engine native -j"$(nproc)" BUILD="$BUILD_DIR" \
       LDFLAGS="-static-libstdc++ -static-libgcc" >"$BUILD_DIR/build.log" 2>&1 \
     && "$BUILD_DIR/chromalab" manifest >/dev/null; then
    cp "$BUILD_DIR/chromalab" bin/chromalab-linux-x64
    echo "  ✓ bin/chromalab-linux-x64 rebuilt from source"
  else
    tail -n 20 "$BUILD_DIR/build.log"
    echo "  ! Compilation failed - deploying the committed bin/chromalab-linux-x64"
  fi
  rm -rf "$BUILD_DIR"
else
  echo "▸ No C++ compiler available - deploying the committed bin/chromalab-linux-x64"
fi
chmod +x bin/chromalab-linux-x64

if command -v emcc >/dev/null 2>&1; then
  echo "▸ Compiling the C++ engine to WebAssembly…"
  bash engine/build-wasm.sh || echo "  ! WebAssembly build failed - deploying the committed build"
fi
if [ -f public/engine/chromalab.wasm ]; then
  echo "  ✓ WebAssembly engine included (in-browser editing)"
else
  echo "  ! No WebAssembly engine (public/engine/) - the editor will use the /api backend"
fi

set -e
echo "▸ Building the frontend…"
npx vite build
