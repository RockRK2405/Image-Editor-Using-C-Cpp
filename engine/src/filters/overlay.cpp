/**
 * @file overlay.cpp
 * Watermark with a stencil image (generalizes the classic watermark()).
 */
#include <algorithm>

#include "../Color.h"
#include "../Filters.h"

using namespace engine;

namespace filters {

PNG watermark(PNG image, const PNG& stencil, double boost, double threshold,
              bool stretch, double scale) {
  unsigned w = image.width(), h = image.height();
  unsigned sw = stencil.width(), sh = stencil.height();
  if (sw == 0 || sh == 0 || w == 0 || h == 0) { return image; }
  if (scale <= 0) { scale = 1.0; }

  for (unsigned y = 0; y < h; y++) {
    for (unsigned x = 0; x < w; x++) {
      unsigned sx, sy;
      if (stretch) {
        // Sample the stencil as if it were resized to cover the whole image.
        sx = std::min(sw - 1, (unsigned)((x + 0.5) * sw / w));
        sy = std::min(sh - 1, (unsigned)((y + 0.5) * sh / h));
      } else {
        // Top-left aligned at the stencil's own size (in original-image pixels).
        sx = (unsigned)(x / scale);
        sy = (unsigned)(y / scale);
        if (sx >= sw || sy >= sh) { continue; }
      }
      if (stencil.getPixel(sx, sy).l >= threshold - 1e-9) {
        uiuc::HSLAPixel& p = image.getPixel(x, y);
        p.l = std::min(1.0, p.l + boost);
      }
    }
  }
  return image;
}

}  // namespace filters
