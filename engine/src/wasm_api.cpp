/**
 * @file wasm_api.cpp
 * C API exported to JavaScript when the engine is compiled to WebAssembly
 * (see engine/build-wasm.sh). The browser decodes images itself, so this API
 * works on raw 8-bit RGBA buffers. Used by src/engine/engine.worker.ts.
 */
#include <cstdint>
#include <cstdlib>
#include <string>
#include <vector>

#include "Engine.h"

#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#define CL_EXPORT extern "C" EMSCRIPTEN_KEEPALIVE
#else
#define CL_EXPORT extern "C"
#endif

using namespace engine;

namespace {
std::string g_manifest;
std::string g_error;
unsigned g_width = 0, g_height = 0;
PNG g_stencil;
}  // namespace

CL_EXPORT const char* cl_version() { return ENGINE_VERSION; }

CL_EXPORT const char* cl_manifest() {
  if (g_manifest.empty()) { g_manifest = manifestJSON(); }
  return g_manifest.c_str();
}

CL_EXPORT void* cl_alloc(uint32_t bytes) { return std::malloc(bytes); }

CL_EXPORT void cl_free(void* ptr) { std::free(ptr); }

CL_EXPORT const char* cl_last_error() { return g_error.c_str(); }

CL_EXPORT uint32_t cl_result_width() { return g_width; }

CL_EXPORT uint32_t cl_result_height() { return g_height; }

/** Sets (or, with a null buffer, clears) the watermark stencil. */
CL_EXPORT int cl_set_stencil(const uint8_t* rgba, uint32_t width, uint32_t height) {
  if (rgba == nullptr || width == 0 || height == 0) {
    g_stencil = PNG();
  } else {
    g_stencil = fromRGBA(rgba, width, height);
  }
  return 1;
}

/**
 * Runs the pipeline `spec` on an RGBA image.
 *
 * `rgba` must come from cl_alloc() and is freed by this call (to keep peak
 * memory low on large images). Returns a new RGBA buffer (free it with
 * cl_free) whose size is given by cl_result_width()/cl_result_height(), or
 * null on error (see cl_last_error()).
 */
CL_EXPORT uint8_t* cl_process(uint8_t* rgba, uint32_t width, uint32_t height,
                              const char* spec, double scale) {
  g_error.clear();
  std::vector<Op> ops;
  if (!parsePipeline(spec ? spec : "", ops, g_error)) {
    std::free(rgba);
    return nullptr;
  }
  PNG image = fromRGBA(rgba, width, height);
  std::free(rgba);

  Context ctx;
  ctx.scale = (scale > 0 && scale <= 1) ? scale : 1.0;
  ctx.stencil = g_stencil.width() ? &g_stencil : nullptr;
  runPipeline(image, ops, ctx);

  g_width = image.width();
  g_height = image.height();
  uint8_t* out = (uint8_t*)std::malloc((size_t)g_width * g_height * 4);
  if (out == nullptr) {
    g_error = "Out of memory";
    return nullptr;
  }
  toRGBA(image, out);
  return out;
}
