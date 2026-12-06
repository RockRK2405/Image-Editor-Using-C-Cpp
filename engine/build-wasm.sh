#!/usr/bin/env bash
# Compiles the C++ engine to WebAssembly for instant, in-browser editing.
# Output: public/engine/chromalab.mjs + public/engine/chromalab.wasm
#
# Needs Emscripten (https://emscripten.org/docs/getting_started/downloads.html):
#   macOS:   brew install emscripten
#   others:  install the emsdk, then `source ./emsdk_env.sh`
# Without a local `em++`, the official Docker image is used if Docker is available.
#
# Until this has been run, the web app falls back to the serverless C++ backend.
set -euo pipefail

ENGINE_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(cd "$ENGINE_DIR/.." && pwd)"
OUT_DIR="$REPO_DIR/public/engine"
mkdir -p "$OUT_DIR"

# Source paths are relative to engine/ (the globs expand here).
cd "$ENGINE_DIR"
SOURCES=(
  src/wasm_api.cpp src/Pipeline.cpp src/Registry.cpp src/filters/*.cpp
  ../ImageTransform/ImageTransform.cpp
  ../ImageTransform/uiuc/PNG.cpp
  ../ImageTransform/uiuc/HSLAPixel.cpp
  ../ImageTransform/uiuc/lodepng/lodepng.cpp
)

EXPORTS=_cl_version,_cl_manifest,_cl_alloc,_cl_free,_cl_last_error,_cl_result_width,_cl_result_height,_cl_set_stencil,_cl_process

FLAGS=(
  -std=c++17 -O3 -I../ImageTransform -Isrc
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=createChromaLab
  -sENVIRONMENT=web,worker
  -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=64MB -sMAXIMUM_MEMORY=4GB
  -sFILESYSTEM=0
  -sEXPORTED_FUNCTIONS="$EXPORTS"
  -sEXPORTED_RUNTIME_METHODS=HEAPU8
  -o "$OUT_DIR/chromalab.mjs"
)

if command -v em++ >/dev/null 2>&1; then
  echo "Compiling engine to WebAssembly with $(command -v em++)…"
  em++ "${SOURCES[@]}" "${FLAGS[@]}"
elif command -v docker >/dev/null 2>&1; then
  echo "em++ not found - using the emscripten/emsdk Docker image…"
  docker run --rm -v "$REPO_DIR":/src -w /src/engine -u "$(id -u):$(id -g)" \
    emscripten/emsdk:latest \
    em++ "${SOURCES[@]}" "${FLAGS[@]/#$OUT_DIR//src/public/engine}"
else
  echo "error: Emscripten (em++) is not installed and Docker is not available." >&2
  echo "       Install it (macOS: brew install emscripten) and run this script again." >&2
  exit 1
fi

ls -lh "$OUT_DIR"
echo "Done. The editor will now process images in the browser."
