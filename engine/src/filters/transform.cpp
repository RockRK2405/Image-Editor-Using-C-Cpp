/**
 * @file transform.cpp
 * Geometric transforms: flip and rotate.
 */
#include <utility>

#include "../Filters.h"

namespace filters {

PNG flip(PNG image, bool horizontal, bool vertical) {
  unsigned w = image.width(), h = image.height();
  if (horizontal) {
    for (unsigned y = 0; y < h; y++) {
      for (unsigned x = 0; x < w / 2; x++) {
        std::swap(image.getPixel(x, y), image.getPixel(w - 1 - x, y));
      }
    }
  }
  if (vertical) {
    for (unsigned y = 0; y < h / 2; y++) {
      for (unsigned x = 0; x < w; x++) {
        std::swap(image.getPixel(x, y), image.getPixel(x, h - 1 - y));
      }
    }
  }
  return image;
}

PNG rotate(PNG image, int quarterTurnsClockwise) {
  int turns = ((quarterTurnsClockwise % 4) + 4) % 4;
  if (turns == 0) { return image; }
  if (turns == 2) { return flip(std::move(image), true, true); }

  unsigned w = image.width(), h = image.height();
  PNG out(h, w);
  for (unsigned y = 0; y < h; y++) {
    for (unsigned x = 0; x < w; x++) {
      if (turns == 1) {
        out.getPixel(h - 1 - y, x) = image.getPixel(x, y);  // 90° clockwise
      } else {
        out.getPixel(y, w - 1 - x) = image.getPixel(x, y);  // 90° counter-clockwise
      }
    }
  }
  return out;
}

}  // namespace filters
