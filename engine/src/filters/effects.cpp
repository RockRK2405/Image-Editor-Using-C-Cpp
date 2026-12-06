/**
 * @file effects.cpp
 * Vignette, Gaussian blur, sharpen, pixelate and film grain.
 */
#include <cmath>
#include <cstdint>
#include <vector>

#include "../Color.h"
#include "../Filters.h"

using namespace engine;

namespace {

int clampi(int v, int lo, int hi) { return v < lo ? lo : (v > hi ? hi : v); }

double smoothstep(double e0, double e1, double x) {
  double t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3.0 - 2.0 * t);
}

// --- Gaussian blur on a single float plane -----------------------------------
// Three successive box blurs approximate a Gaussian (central limit theorem);
// each box blur is O(1) per pixel thanks to running sums.

std::vector<int> boxSizesForGauss(double sigma, int n) {
  double wIdeal = std::sqrt((12.0 * sigma * sigma / n) + 1.0);
  int wl = (int)std::floor(wIdeal);
  if (wl % 2 == 0) { wl--; }
  int wu = wl + 2;
  double mIdeal = (12.0 * sigma * sigma - n * wl * wl - 4.0 * n * wl - 3.0 * n) / (-4.0 * wl - 4.0);
  int m = (int)std::round(mIdeal);
  std::vector<int> sizes;
  for (int i = 0; i < n; i++) { sizes.push_back(i < m ? wl : wu); }
  return sizes;
}

void boxBlurH(const float* src, float* dst, int w, int h, int r) {
  double inv = 1.0 / (2 * r + 1);
  for (int y = 0; y < h; y++) {
    const float* row = src + (size_t)y * w;
    float* out = dst + (size_t)y * w;
    double acc = 0;
    for (int i = -r; i <= r; i++) { acc += row[clampi(i, 0, w - 1)]; }
    for (int x = 0; x < w; x++) {
      out[x] = (float)(acc * inv);
      acc += row[clampi(x + r + 1, 0, w - 1)] - row[clampi(x - r, 0, w - 1)];
    }
  }
}

void boxBlurV(const float* src, float* dst, int w, int h, int r) {
  // Row-major friendly: keep one running sum per column.
  double inv = 1.0 / (2 * r + 1);
  std::vector<double> acc(w, 0.0);
  for (int i = -r; i <= r; i++) {
    const float* row = src + (size_t)clampi(i, 0, h - 1) * w;
    for (int x = 0; x < w; x++) { acc[x] += row[x]; }
  }
  for (int y = 0; y < h; y++) {
    float* out = dst + (size_t)y * w;
    const float* add = src + (size_t)clampi(y + r + 1, 0, h - 1) * w;
    const float* sub = src + (size_t)clampi(y - r, 0, h - 1) * w;
    for (int x = 0; x < w; x++) {
      out[x] = (float)(acc[x] * inv);
      acc[x] += add[x] - sub[x];
    }
  }
}

void blurPlane(std::vector<float>& plane, std::vector<float>& tmp, int w, int h, double sigma) {
  for (int size : boxSizesForGauss(sigma, 3)) {
    int r = (size - 1) / 2;
    if (r < 1) { continue; }
    boxBlurH(plane.data(), tmp.data(), w, h, r);
    boxBlurV(tmp.data(), plane.data(), w, h, r);
  }
}

uint32_t hash32(uint32_t x) {
  x ^= x >> 16; x *= 0x7feb352dU;
  x ^= x >> 15; x *= 0x846ca68bU;
  x ^= x >> 16;
  return x;
}

}  // namespace

namespace filters {

/**
 * Darkens (amount > 0) or lightens (amount < 0) the image towards its edges.
 * `size` (0..1) is where the falloff starts and `feather` (0..1) how soft it is.
 */
PNG vignette(PNG image, double amount, double size, double feather) {
  double w = image.width(), h = image.height();
  double cx = (w - 1) / 2.0, cy = (h - 1) / 2.0;
  double start = size;
  double end = start + 0.05 + feather * 0.95;
  forEachPixel(image, [&](uiuc::HSLAPixel& p, unsigned x, unsigned y) {
    double dx = (x - cx) / (w / 2.0);
    double dy = (y - cy) / (h / 2.0);
    double d = std::sqrt(dx * dx + dy * dy) / std::sqrt(2.0);  // 0 center, 1 corners
    double t = smoothstep(start, end, d);
    if (amount >= 0) {
      p.l = p.l * (1.0 - amount * t);
    } else {
      p.l = p.l + (1.0 - p.l) * (-amount) * t;
    }
  });
  return image;
}

/**
 * Gaussian blur with standard deviation `radius` pixels, done in RGB with
 * premultiplied alpha so transparent edges don't bleed dark halos.
 */
PNG gaussianBlur(PNG image, double radius) {
  if (radius < 0.3) { return image; }
  int w = image.width(), h = image.height();
  size_t n = (size_t)w * h;
  std::vector<float> r(n), g(n), b(n), a(n), tmp(n);
  for (int y = 0; y < h; y++) {
    for (int x = 0; x < w; x++) {
      const uiuc::HSLAPixel& p = image.getPixel(x, y);
      RGB c = hslToRgb(p.h, p.s, p.l);
      size_t i = (size_t)y * w + x;
      r[i] = (float)(c.r * p.a);
      g[i] = (float)(c.g * p.a);
      b[i] = (float)(c.b * p.a);
      a[i] = (float)p.a;
    }
  }
  blurPlane(r, tmp, w, h, radius);
  blurPlane(g, tmp, w, h, radius);
  blurPlane(b, tmp, w, h, radius);
  blurPlane(a, tmp, w, h, radius);
  for (int y = 0; y < h; y++) {
    for (int x = 0; x < w; x++) {
      uiuc::HSLAPixel& p = image.getPixel(x, y);
      size_t i = (size_t)y * w + x;
      double alpha = a[i];
      RGB c{0, 0, 0};
      if (alpha > 1e-6) { c = {r[i] / alpha, g[i] / alpha, b[i] / alpha}; }
      rgbToHsl(c, p.h, p.s, p.l);
      p.a = clamp01(alpha);
    }
  }
  return image;
}

/**
 * Unsharp mask on the luminance channel: l + amount * (l - blurred l).
 * Sharpening luminance only avoids colored fringes.
 */
PNG sharpen(PNG image, double amount, double radius) {
  if (amount <= 0 || radius < 0.3) { return image; }
  int w = image.width(), h = image.height();
  size_t n = (size_t)w * h;
  std::vector<float> lum(n), tmp(n);
  for (int y = 0; y < h; y++) {
    for (int x = 0; x < w; x++) { lum[(size_t)y * w + x] = (float)image.getPixel(x, y).l; }
  }
  blurPlane(lum, tmp, w, h, radius);
  for (int y = 0; y < h; y++) {
    for (int x = 0; x < w; x++) {
      uiuc::HSLAPixel& p = image.getPixel(x, y);
      p.l = clamp01(p.l + amount * (p.l - lum[(size_t)y * w + x]));
    }
  }
  return image;
}

/** Replaces each blockSize x blockSize block by its average color. */
PNG pixelate(PNG image, unsigned blockSize) {
  if (blockSize < 2) { return image; }
  unsigned w = image.width(), h = image.height();
  for (unsigned by = 0; by < h; by += blockSize) {
    for (unsigned bx = 0; bx < w; bx += blockSize) {
      unsigned ex = std::min(bx + blockSize, w), ey = std::min(by + blockSize, h);
      double r = 0, g = 0, b = 0, a = 0, count = 0;
      for (unsigned y = by; y < ey; y++) {
        for (unsigned x = bx; x < ex; x++) {
          const uiuc::HSLAPixel& p = image.getPixel(x, y);
          RGB c = hslToRgb(p.h, p.s, p.l);
          r += c.r * p.a; g += c.g * p.a; b += c.b * p.a; a += p.a;
          count++;
        }
      }
      uiuc::HSLAPixel avg;
      RGB c{0, 0, 0};
      if (a > 1e-9) { c = {r / a, g / a, b / a}; }
      rgbToHsl(c, avg.h, avg.s, avg.l);
      avg.a = a / count;
      for (unsigned y = by; y < ey; y++) {
        for (unsigned x = bx; x < ex; x++) { image.getPixel(x, y) = avg; }
      }
    }
  }
  return image;
}

/** Adds monochrome film grain (deterministic for a given seed). */
PNG filmGrain(PNG image, double amount, unsigned seed) {
  if (amount <= 0) { return image; }
  forEachPixel(image, [&](uiuc::HSLAPixel& p, unsigned x, unsigned y) {
    uint32_t hsh = hash32(x * 0x9E3779B1U ^ hash32(y + seed * 0x85EBCA77U));
    // Sum of two uniforms -> triangular distribution in [-1, 1], looks more natural.
    double n = ((hsh & 0xFFFF) / 65535.0) + ((hsh >> 16) / 65535.0) - 1.0;
    // Grain is most visible in the midtones, like real film.
    double midtone = 1.0 - std::fabs(2.0 * p.l - 1.0) * 0.6;
    p.l = clamp01(p.l + n * amount * 0.22 * midtone);
  });
  return image;
}

}  // namespace filters
