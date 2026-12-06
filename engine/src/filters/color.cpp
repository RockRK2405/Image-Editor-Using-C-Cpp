/**
 * @file color.cpp
 * Color looks: sepia, invert, posterize and threshold.
 */
#include <cmath>

#include "../Color.h"
#include "../Filters.h"

using namespace engine;

namespace filters {

/** Classic sepia tone, blended with the original by `intensity`. */
PNG sepia(PNG image, double intensity) {
  forEachRGB(image, [&](RGB& c, unsigned, unsigned) {
    double r = 0.393 * c.r + 0.769 * c.g + 0.189 * c.b;
    double g = 0.349 * c.r + 0.686 * c.g + 0.168 * c.b;
    double b = 0.272 * c.r + 0.534 * c.g + 0.131 * c.b;
    c.r += (r - c.r) * intensity;
    c.g += (g - c.g) * intensity;
    c.b += (b - c.b) * intensity;
  });
  return image;
}

/**
 * Photographic negative. In HSL this is exact and needs no RGB round trip:
 * inverting RGB rotates the hue by 180° and mirrors the luminance.
 */
PNG invert(PNG image) {
  forEachPixel(image, [&](uiuc::HSLAPixel& p, unsigned, unsigned) {
    p.h = wrapHue(p.h + 180.0);
    p.l = 1.0 - p.l;
  });
  return image;
}

/** Reduces every RGB channel to `levels` distinct values. */
PNG posterize(PNG image, int levels) {
  if (levels < 2) { levels = 2; }
  double steps = levels - 1;
  forEachRGB(image, [&](RGB& c, unsigned, unsigned) {
    c.r = std::round(clamp01(c.r) * steps) / steps;
    c.g = std::round(clamp01(c.g) * steps) / steps;
    c.b = std::round(clamp01(c.b) * steps) / steps;
  });
  return image;
}

/** Pixels at or above `level` luminance become white, the rest black. */
PNG threshold(PNG image, double level) {
  forEachPixel(image, [&](uiuc::HSLAPixel& p, unsigned, unsigned) {
    p.h = 0;
    p.s = 0;
    p.l = (p.l >= level) ? 1.0 : 0.0;
  });
  return image;
}

}  // namespace filters
