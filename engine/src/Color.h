/**
 * @file Color.h
 * Double-precision HSL <-> RGB helpers for filters that are easier to write
 * in RGB (blur, sepia, contrast, ...). Pixels are stored as HSLA in uiuc::PNG.
 */
#pragma once

#include <algorithm>
#include <cmath>

#include "uiuc/PNG.h"

namespace engine {

struct RGB {
  double r, g, b;  // each 0..1
};

inline double clamp01(double v) { return v < 0.0 ? 0.0 : (v > 1.0 ? 1.0 : v); }

inline double clampd(double v, double lo, double hi) { return v < lo ? lo : (v > hi ? hi : v); }

/** Wraps a hue in degrees into [0, 360). */
inline double wrapHue(double h) {
  h = std::fmod(h, 360.0);
  if (h < 0) { h += 360.0; }
  return h;
}

inline RGB hslToRgb(double h, double s, double l) {
  if (s <= 1e-9) { return {l, l, l}; }
  double c = (1.0 - std::fabs(2.0 * l - 1.0)) * s;
  double hh = wrapHue(h) / 60.0;
  double x = c * (1.0 - std::fabs(std::fmod(hh, 2.0) - 1.0));
  double r = 0, g = 0, b = 0;
  if (hh < 1)      { r = c; g = x; }
  else if (hh < 2) { r = x; g = c; }
  else if (hh < 3) { g = c; b = x; }
  else if (hh < 4) { g = x; b = c; }
  else if (hh < 5) { r = x; b = c; }
  else             { r = c; b = x; }
  double m = l - c / 2.0;
  return {r + m, g + m, b + m};
}

inline void rgbToHsl(RGB c, double& h, double& s, double& l) {
  double r = clamp01(c.r), g = clamp01(c.g), b = clamp01(c.b);
  double mx = std::max(r, std::max(g, b));
  double mn = std::min(r, std::min(g, b));
  double chroma = mx - mn;
  l = 0.5 * (mx + mn);
  if (chroma < 1e-9) {  // gray: hue undefined, keep it at 0 like uiuc::rgb2hsl
    h = 0;
    s = 0;
    return;
  }
  s = clamp01(chroma / (1.0 - std::fabs(2.0 * l - 1.0)));
  if (mx == r)      { h = std::fmod((g - b) / chroma, 6.0); }
  else if (mx == g) { h = (b - r) / chroma + 2.0; }
  else              { h = (r - g) / chroma + 4.0; }
  h *= 60.0;
  if (h < 0) { h += 360.0; }
}

/**
 * Calls fn(RGB& color, unsigned x, unsigned y) for every pixel, letting the
 * filter work in RGB; the (clamped) result is converted back to HSL.
 */
template <class Fn>
void forEachRGB(uiuc::PNG& image, Fn fn) {
  for (unsigned y = 0; y < image.height(); y++) {
    for (unsigned x = 0; x < image.width(); x++) {
      uiuc::HSLAPixel& p = image.getPixel(x, y);
      RGB c = hslToRgb(p.h, p.s, p.l);
      fn(c, x, y);
      rgbToHsl(c, p.h, p.s, p.l);
    }
  }
}

/** Calls fn(HSLAPixel& pixel, unsigned x, unsigned y) for every pixel, row by row. */
template <class Fn>
void forEachPixel(uiuc::PNG& image, Fn fn) {
  for (unsigned y = 0; y < image.height(); y++) {
    for (unsigned x = 0; x < image.width(); x++) {
      fn(image.getPixel(x, y), x, y);
    }
  }
}

}  // namespace engine
