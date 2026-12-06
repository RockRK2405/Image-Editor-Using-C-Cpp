/**
 * @file Filters.h
 * The image filters, written in the same style as ImageTransform.cpp:
 * each takes a PNG by value, modifies it and returns it.
 *
 * The four original functions (grayscale, illinify, createSpotlight and
 * watermark) live in ImageTransform/ImageTransform.cpp and are used as-is.
 */
#pragma once

#include "uiuc/PNG.h"

namespace filters {

using uiuc::HSLAPixel;
using uiuc::PNG;

// ---- Adjust (filters/adjust.cpp) -----------------------------------------
PNG brightness(PNG image, double amount);   // amount: -1 (black) .. 1 (white)
PNG contrast(PNG image, double amount);     // amount: -1 (flat gray) .. 1 (2x contrast)
PNG saturation(PNG image, double amount);   // amount: -1 (gray) .. 1 (2x saturation)
PNG hueShift(PNG image, double degrees);    // rotates every hue on the color wheel
PNG warmth(PNG image, double amount);       // amount: -1 (cool/blue) .. 1 (warm/orange)

// ---- Color (filters/color.cpp) -------------------------------------------
PNG sepia(PNG image, double intensity);     // intensity: 0..1
PNG invert(PNG image);                      // photographic negative
PNG posterize(PNG image, int levels);       // levels per RGB channel, >= 2
PNG threshold(PNG image, double level);     // pure black & white at luminance `level` (0..1)

// ---- Effects (filters/effects.cpp) ---------------------------------------
PNG vignette(PNG image, double amount, double size, double feather);
PNG gaussianBlur(PNG image, double radius);              // radius in pixels
PNG sharpen(PNG image, double amount, double radius);    // unsharp mask on luminance
PNG pixelate(PNG image, unsigned blockSize);             // block size in pixels
PNG filmGrain(PNG image, double amount, unsigned seed);  // amount: 0..1

// ---- Overlay (filters/overlay.cpp) ---------------------------------------
/**
 * Watermark with options. A pixel is lightened by `boost` when the stencil's
 * luminance at that position is >= `threshold`. With `stretch` the stencil is
 * scaled to cover the image; otherwise it is placed at the top-left corner at
 * its original size (as the classic watermark() does).
 */
PNG watermark(PNG image, const PNG& stencil, double boost, double threshold,
              bool stretch, double scale);

// ---- Transform (filters/transform.cpp) -----------------------------------
PNG flip(PNG image, bool horizontal, bool vertical);
PNG rotate(PNG image, int quarterTurnsClockwise);       // 1 = 90°, 2 = 180°, 3 = 270°

}  // namespace filters
