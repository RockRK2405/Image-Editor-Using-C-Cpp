/**
 * @file Engine.h
 * ChromaLab engine: a data-driven filter pipeline on top of uiuc::PNG.
 *
 * The same sources are compiled two ways:
 *   - natively (g++/clang++) into the `chromalab` CLI, which powers the
 *     serverless backend (api/process) and is handy for local testing;
 *   - to WebAssembly (Emscripten) for instant, in-browser editing.
 *
 * To add a new filter, see Registry.cpp. The web UI builds its controls
 * from the manifest generated from that table, so no frontend change is needed.
 */
#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include "uiuc/PNG.h"

namespace engine {

using uiuc::PNG;

constexpr const char* ENGINE_NAME = "ChromaLab";
constexpr const char* ENGINE_VERSION = "1.0.0";

/** How the web UI should render a parameter. */
enum class Widget {
  Slider,   ///< numeric slider
  Hue,      ///< slider with a rainbow track (degrees)
  Toggle,   ///< on/off switch (value 0 or 1)
  Select,   ///< dropdown; value is the option index
  PointX,   ///< horizontal position in % (pairs with PointY; pickable on the canvas)
  PointY    ///< vertical position in %
};

struct Param {
  std::string id;
  std::string label;
  Widget widget;
  double min;
  double max;
  double step;
  double def;
  std::string unit;                  ///< shown next to the value, e.g. "%", "px", "°"
  std::vector<std::string> options;  ///< Select only
};

// Small builders so that the filter table in Registry.cpp stays readable.
Param slider(const std::string& id, const std::string& label, double min, double max,
             double step, double def, const std::string& unit = "");
Param hue(const std::string& id, const std::string& label, double min, double max, double def);
Param toggle(const std::string& id, const std::string& label, bool def);
Param select(const std::string& id, const std::string& label,
             const std::vector<std::string>& options, int def = 0);
Param pointX(const std::string& id, const std::string& label, double def);
Param pointY(const std::string& id, const std::string& label, double def);

/** Information a filter may need besides its own parameter values. */
struct Context {
  /**
   * Size of the image being processed relative to the original photo.
   * The editor renders a downscaled preview (scale < 1) while you edit and the
   * full image (scale = 1) on export; filters with sizes in pixels (blur
   * radius, pixel size, ...) multiply them by `scale` so both look the same.
   */
  double scale = 1.0;
  /** Stencil image for the watermark filter (may be null). */
  const PNG* stencil = nullptr;
};

/** Applies a filter in place. `values` holds one value per Param, in order. */
using ApplyFn = void (*)(PNG& image, const double* values, const Context& ctx);

struct Filter {
  std::string id;           ///< stable identifier used in pipeline specs, e.g. "brightness"
  std::string name;         ///< display name
  std::string category;     ///< "Adjust", "Color", "Effects", "Overlay", "Transform"
  std::string description;  ///< one-line description shown in the UI
  bool classic;             ///< one of the original ImageTransform functions
  std::vector<Param> params;
  ApplyFn apply;
};

/** All filters, in display order (defined in Registry.cpp). */
const std::vector<Filter>& registry();
const Filter* findFilter(const std::string& id);

/** JSON description of every filter and parameter, consumed by the web UI. */
std::string manifestJSON();

/** One step of a pipeline: a filter and its parameter values. */
struct Op {
  const Filter* filter;
  std::vector<double> values;
};

/**
 * Parses a pipeline spec such as
 *     "grayscale;contrast:amount=30;spotlight:x=50,y=40,radius=35"
 * Steps are separated by ';', parameters by ','. Omitted parameters use their
 * defaults and values are clamped to the parameter's range.
 * Returns false and sets `error` if the spec is invalid.
 */
bool parsePipeline(const std::string& spec, std::vector<Op>& ops, std::string& error);

/** Runs every step of `ops` on `image`, in order. */
void runPipeline(PNG& image, const std::vector<Op>& ops, const Context& ctx);

/** Converts 8-bit RGBA pixels (row-major) into an HSLA PNG and back. */
PNG fromRGBA(const uint8_t* rgba, unsigned width, unsigned height);
void toRGBA(const PNG& image, uint8_t* rgba);

}  // namespace engine
