/**
 * @file Registry.cpp
 * The table of every filter the editor offers.
 *
 * ┌──────────────────────── Adding a new filter ────────────────────────┐
 * │ 1. Write it, e.g. in engine/src/filters/color.cpp:                  │
 * │        PNG duotone(PNG image, double hueA, double hueB) { ... }     │
 * │    and declare it in engine/src/Filters.h.                          │
 * │ 2. Add an entry to the table below: id, name, category,             │
 * │    description, parameters, and a lambda that calls your function.  │
 * │ 3. Rebuild: `npm run build:engine` (native backend + WebAssembly).  │
 * │ The web UI picks the new filter up automatically from the manifest. │
 * └─────────────────────────────────────────────────────────────────────┘
 *
 * Parameter builders (see Engine.h):
 *   slider(id, label, min, max, step, default, unit)   hue(id, label, min, max, default)
 *   toggle(id, label, default)                          select(id, label, {options}, default)
 *   pointX(id, label, default%) / pointY(...)           -> pickable on the canvas
 *
 * Inside the lambda, `v[i]` is the value of the i-th parameter and `ctx.scale`
 * is the preview scale: multiply sizes in pixels by it.
 */
#include <algorithm>
#include <cmath>
#include <utility>

#include "Engine.h"
#include "Filters.h"
#include "ImageTransform.h"

namespace engine {

const std::vector<Filter>& registry() {
  static const std::vector<Filter> filters = {

    // ───────────────────────────── Adjust ─────────────────────────────
    {"brightness", "Brightness", "Adjust", "Lighten or darken the whole image", false,
     {slider("amount", "Amount", -100, 100, 1, 0, "%")},
     [](PNG& img, const double* v, const Context&) {
       img = filters::brightness(std::move(img), v[0] / 100.0 * 0.8);
     }},

    {"contrast", "Contrast", "Adjust", "Make darks darker and lights lighter", false,
     {slider("amount", "Amount", -100, 100, 1, 0, "%")},
     [](PNG& img, const double* v, const Context&) {
       img = filters::contrast(std::move(img), v[0] / 100.0);
     }},

    {"saturation", "Saturation", "Adjust", "Boost or mute the colors", false,
     {slider("amount", "Amount", -100, 100, 1, 0, "%")},
     [](PNG& img, const double* v, const Context&) {
       img = filters::saturation(std::move(img), v[0] / 100.0);
     }},

    {"hue", "Hue Shift", "Adjust", "Rotate every color around the color wheel", false,
     {hue("degrees", "Rotation", -180, 180, 0)},
     [](PNG& img, const double* v, const Context&) {
       img = filters::hueShift(std::move(img), v[0]);
     }},

    {"warmth", "Warmth", "Adjust", "Cooler blues or warmer oranges", false,
     {slider("amount", "Amount", -100, 100, 1, 0, "%")},
     [](PNG& img, const double* v, const Context&) {
       img = filters::warmth(std::move(img), v[0] / 100.0);
     }},

    // ───────────────────────────── Color ──────────────────────────────
    {"grayscale", "Grayscale", "Color", "Remove all color (saturation = 0)", true,
     {},
     [](PNG& img, const double*, const Context&) {
       img = grayscale(std::move(img));  // ImageTransform.cpp
     }},

    {"illinify", "Illinify", "Color", "Every hue becomes Illini Orange or Illini Blue", true,
     {},
     [](PNG& img, const double*, const Context&) {
       img = illinify(std::move(img));  // ImageTransform.cpp
     }},

    {"sepia", "Sepia", "Color", "Warm, old-photograph brown tones", false,
     {slider("intensity", "Intensity", 0, 100, 1, 100, "%")},
     [](PNG& img, const double* v, const Context&) {
       img = filters::sepia(std::move(img), v[0] / 100.0);
     }},

    {"invert", "Invert", "Color", "Photographic negative", false,
     {},
     [](PNG& img, const double*, const Context&) {
       img = filters::invert(std::move(img));
     }},

    {"posterize", "Posterize", "Color", "Flatten colors into a few bands", false,
     {slider("levels", "Levels", 2, 16, 1, 5)},
     [](PNG& img, const double* v, const Context&) {
       img = filters::posterize(std::move(img), (int)v[0]);
     }},

    {"threshold", "Threshold", "Color", "Pure black and white", false,
     {slider("level", "Level", 0, 100, 1, 50, "%")},
     [](PNG& img, const double* v, const Context&) {
       img = filters::threshold(std::move(img), v[0] / 100.0);
     }},

    // ──────────────────────────── Effects ─────────────────────────────
    {"spotlight", "Spotlight", "Effects", "Darken everything except a bright spot", true,
     {pointX("x", "Center X", 50), pointY("y", "Center Y", 50),
      slider("radius", "Radius", 5, 150, 1, 45, "%"),
      slider("strength", "Strength", 0, 100, 1, 80, "%")},
     [](PNG& img, const double* v, const Context&) {
       double w = img.width(), h = img.height();
       double cx = v[0] / 100.0 * (w - 1);
       double cy = v[1] / 100.0 * (h - 1);
       double radius = v[2] / 100.0 * std::min(w, h);  // % of the shorter side
       img = createSpotlight(std::move(img), cx, cy, radius, v[3] / 100.0);  // ImageTransform.cpp
     }},

    {"vignette", "Vignette", "Effects", "Fade the edges to draw the eye inwards", false,
     {slider("amount", "Amount", -100, 100, 1, 60, "%"),
      slider("size", "Size", 0, 100, 1, 35, "%"),
      slider("feather", "Feather", 0, 100, 1, 60, "%")},
     [](PNG& img, const double* v, const Context&) {
       img = filters::vignette(std::move(img), v[0] / 100.0, v[1] / 100.0, v[2] / 100.0);
     }},

    {"blur", "Blur", "Effects", "Soft Gaussian blur", false,
     {slider("radius", "Radius", 0, 60, 0.5, 4, "px")},
     [](PNG& img, const double* v, const Context& ctx) {
       img = filters::gaussianBlur(std::move(img), v[0] * ctx.scale);
     }},

    {"sharpen", "Sharpen", "Effects", "Crisper edges and details", false,
     {slider("amount", "Amount", 0, 300, 1, 80, "%"),
      slider("radius", "Radius", 0.5, 10, 0.5, 1.5, "px")},
     [](PNG& img, const double* v, const Context& ctx) {
       img = filters::sharpen(std::move(img), v[0] / 100.0, v[1] * ctx.scale);
     }},

    {"pixelate", "Pixelate", "Effects", "Chunky retro mosaic", false,
     {slider("size", "Pixel size", 2, 120, 1, 16, "px")},
     [](PNG& img, const double* v, const Context& ctx) {
       unsigned size = (unsigned)std::max(1.0, std::round(v[0] * ctx.scale));
       img = filters::pixelate(std::move(img), size);
     }},

    {"grain", "Film Grain", "Effects", "Analog film texture", false,
     {slider("amount", "Amount", 0, 100, 1, 35, "%")},
     [](PNG& img, const double* v, const Context&) {
       img = filters::filmGrain(std::move(img), v[0] / 100.0, 1337);
     }},

    // ──────────────────────────── Overlay ─────────────────────────────
    {"watermark", "Watermark", "Overlay", "Lighten the image where the stencil is white", true,
     {slider("boost", "Boost", 0, 100, 1, 20, "%"),
      slider("threshold", "Stencil threshold", 0, 100, 1, 100, "%"),
      toggle("stretch", "Stretch stencil to fit", true)},
     [](PNG& img, const double* v, const Context& ctx) {
       if (ctx.stencil == nullptr) { return; }
       img = filters::watermark(std::move(img), *ctx.stencil, v[0] / 100.0, v[1] / 100.0,
                                v[2] >= 0.5, ctx.scale);
     }},

    // ─────────────────────────── Transform ────────────────────────────
    {"flip", "Flip", "Transform", "Mirror horizontally and/or vertically", false,
     {toggle("horizontal", "Horizontal", true), toggle("vertical", "Vertical", false)},
     [](PNG& img, const double* v, const Context&) {
       img = filters::flip(std::move(img), v[0] >= 0.5, v[1] >= 0.5);
     }},

    {"rotate", "Rotate", "Transform", "Turn the image by 90° steps", false,
     {select("angle", "Angle", {"90° clockwise", "180°", "90° counter-clockwise"}, 0)},
     [](PNG& img, const double* v, const Context&) {
       img = filters::rotate(std::move(img), (int)v[0] + 1);
     }},
  };
  return filters;
}

}  // namespace engine
