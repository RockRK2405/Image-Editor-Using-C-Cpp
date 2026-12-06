/**
 * @file adjust.cpp
 * Basic tonal and color adjustments.
 */
#include "../Color.h"
#include "../Filters.h"

using namespace engine;

namespace filters {

/**
 * Moves every pixel's luminance towards white (amount > 0) or black
 * (amount < 0). Working on the HSL luminance keeps hue and saturation.
 */
PNG brightness(PNG image, double amount) {
  forEachPixel(image, [&](uiuc::HSLAPixel& p, unsigned, unsigned) {
    if (amount > 0) {
      p.l = p.l + (1.0 - p.l) * amount;
    } else {
      p.l = p.l + p.l * amount;
    }
    p.l = clamp01(p.l);
  });
  return image;
}

/** Stretches (or compresses) every RGB channel around middle gray. */
PNG contrast(PNG image, double amount) {
  double k = 1.0 + amount;  // 0 .. 2
  forEachRGB(image, [&](RGB& c, unsigned, unsigned) {
    c.r = (c.r - 0.5) * k + 0.5;
    c.g = (c.g - 0.5) * k + 0.5;
    c.b = (c.b - 0.5) * k + 0.5;
  });
  return image;
}

/** Scales the HSL saturation of every pixel. */
PNG saturation(PNG image, double amount) {
  forEachPixel(image, [&](uiuc::HSLAPixel& p, unsigned, unsigned) {
    p.s = clamp01(p.s * (1.0 + amount));
  });
  return image;
}

/** Rotates every hue around the color wheel (hues wrap around at 360°). */
PNG hueShift(PNG image, double degrees) {
  forEachPixel(image, [&](uiuc::HSLAPixel& p, unsigned, unsigned) {
    p.h = wrapHue(p.h + degrees);
  });
  return image;
}

/** White-balance style shift: more red & less blue makes an image warmer. */
PNG warmth(PNG image, double amount) {
  double red = 1.0 + 0.25 * amount;
  double green = 1.0 + 0.05 * amount;
  double blue = 1.0 - 0.25 * amount;
  forEachRGB(image, [&](RGB& c, unsigned, unsigned) {
    c.r *= red;
    c.g *= green;
    c.b *= blue;
  });
  return image;
}

}  // namespace filters
