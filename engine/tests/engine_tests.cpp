// Unit tests for the ChromaLab engine (run with `make -C engine test`).

#include <cstdlib>
#include <vector>

#include "../../ImageTransform/uiuc/catch/catch.hpp"

#include "Engine.h"
#include "Filters.h"
#include "ImageTransform.h"

using namespace engine;

namespace {

std::vector<uint8_t> randomRGBA(unsigned w, unsigned h, unsigned seed) {
  std::vector<uint8_t> px((size_t)w * h * 4);
  std::srand(seed);
  for (size_t i = 0; i < px.size(); i++) { px[i] = (uint8_t)(std::rand() & 0xFF); }
  return px;
}

std::vector<uint8_t> run(const std::vector<uint8_t>& rgba, unsigned w, unsigned h,
                         const std::string& spec, unsigned* outW = nullptr,
                         unsigned* outH = nullptr) {
  std::vector<Op> ops;
  std::string error;
  REQUIRE(parsePipeline(spec, ops, error));
  PNG img = fromRGBA(rgba.data(), w, h);
  runPipeline(img, ops, Context{});
  if (outW) { *outW = img.width(); }
  if (outH) { *outH = img.height(); }
  std::vector<uint8_t> out((size_t)img.width() * img.height() * 4);
  toRGBA(img, out.data());
  return out;
}

int maxDiff(const std::vector<uint8_t>& a, const std::vector<uint8_t>& b) {
  REQUIRE(a.size() == b.size());
  int d = 0;
  for (size_t i = 0; i < a.size(); i++) { d = std::max(d, std::abs((int)a[i] - (int)b[i])); }
  return d;
}

}  // namespace

TEST_CASE("manifest lists every filter with its parameters") {
  std::string json = manifestJSON();
  REQUIRE(json.front() == '{');
  REQUIRE(json.back() == '}');
  for (const Filter& f : registry()) {
    REQUIRE(json.find("\"id\":\"" + f.id + "\"") != std::string::npos);
    for (const Param& p : f.params) {
      REQUIRE(p.def >= p.min);
      REQUIRE(p.def <= p.max);
    }
  }
}

TEST_CASE("filter ids are unique") {
  const auto& all = registry();
  for (size_t i = 0; i < all.size(); i++) {
    for (size_t j = i + 1; j < all.size(); j++) { REQUIRE(all[i].id != all[j].id); }
  }
}

TEST_CASE("pipeline specs are parsed and validated") {
  std::vector<Op> ops;
  std::string error;

  REQUIRE(parsePipeline(" grayscale ; contrast:amount=30 ;; spotlight:x=10,y=20 ", ops, error));
  REQUIRE(ops.size() == 3);
  REQUIRE(ops[1].values[0] == 30);
  REQUIRE(ops[2].values[0] == 10);
  REQUIRE(ops[2].values[1] == 20);
  REQUIRE(ops[2].values[2] == findFilter("spotlight")->params[2].def);

  REQUIRE(parsePipeline("", ops, error));
  REQUIRE(ops.empty());

  REQUIRE(parsePipeline("brightness:amount=9999", ops, error));
  REQUIRE(ops[0].values[0] == 100);  // clamped

  REQUIRE(parsePipeline("flip:horizontal=false,vertical=on", ops, error));
  REQUIRE(ops[0].values[0] == 0);
  REQUIRE(ops[0].values[1] == 1);

  REQUIRE_FALSE(parsePipeline("nope", ops, error));
  REQUIRE(error.find("nope") != std::string::npos);
  REQUIRE_FALSE(parsePipeline("blur:size=3", ops, error));
  REQUIRE_FALSE(parsePipeline("blur:radius=abc", ops, error));
  REQUIRE_FALSE(parsePipeline("blur:radius", ops, error));
}

TEST_CASE("RGBA -> HSLA -> RGBA round trip is lossless") {
  auto px = randomRGBA(64, 64, 1);
  PNG img = fromRGBA(px.data(), 64, 64);
  std::vector<uint8_t> out(px.size());
  toRGBA(img, out.data());
  REQUIRE(maxDiff(px, out) == 0);
}

TEST_CASE("neutral settings leave the image unchanged") {
  auto px = randomRGBA(40, 30, 2);
  for (const char* spec : {"brightness:amount=0", "contrast:amount=0", "saturation:amount=0",
                           "hue:degrees=0", "warmth:amount=0", "blur:radius=0",
                           "sharpen:amount=0", "grain:amount=0", "sepia:intensity=0",
                           "flip:horizontal=0,vertical=0", "vignette:amount=0"}) {
    INFO(spec);
    REQUIRE(maxDiff(px, run(px, 40, 30, spec)) <= 1);
  }
}

TEST_CASE("transforms are reversible") {
  auto px = randomRGBA(37, 23, 3);
  REQUIRE(maxDiff(px, run(px, 37, 23, "flip:horizontal=1,vertical=1;flip:horizontal=1,vertical=1")) == 0);
  REQUIRE(maxDiff(px, run(px, 37, 23, "invert;invert")) <= 1);

  unsigned w = 0, h = 0;
  run(px, 37, 23, "rotate:angle=0", &w, &h);
  REQUIRE(w == 23);
  REQUIRE(h == 37);
  REQUIRE(maxDiff(px, run(px, 37, 23, "rotate:angle=0;rotate:angle=2")) == 0);
  REQUIRE(maxDiff(px, run(px, 37, 23, "rotate:angle=1;rotate:angle=1")) == 0);
  REQUIRE(maxDiff(px, run(px, 37, 23, "rotate:angle=0;rotate:angle=0;rotate:angle=1")) == 0);
}

TEST_CASE("blur and pixelate keep flat colors flat") {
  std::vector<uint8_t> flat(32 * 32 * 4);
  for (size_t i = 0; i < flat.size(); i += 4) {
    flat[i] = 200; flat[i + 1] = 80; flat[i + 2] = 30; flat[i + 3] = 255;
  }
  REQUIRE(maxDiff(flat, run(flat, 32, 32, "blur:radius=6")) <= 1);
  REQUIRE(maxDiff(flat, run(flat, 32, 32, "pixelate:size=7")) <= 1);
}

TEST_CASE("engine watermark matches the classic watermark()") {
  PNG base(50, 40), stencil(30, 60);
  for (unsigned x = 0; x < 50; x++) {
    for (unsigned y = 0; y < 40; y++) {
      base.getPixel(x, y) = uiuc::HSLAPixel{(double)x * 7, 0.5, (y % 10) / 10.0, 1};
    }
  }
  for (unsigned x = 0; x < 30; x++) {
    for (unsigned y = 0; y < 60; y++) {
      stencil.getPixel(x, y) = uiuc::HSLAPixel{0, 0, ((x + y) % 3 == 0) ? 1.0 : 0.3, 1};
    }
  }
  PNG classic = watermark(base, stencil);
  PNG engineVersion = filters::watermark(base, stencil, 0.2, 1.0, false, 1.0);
  REQUIRE(classic == engineVersion);
}

TEST_CASE("generalized spotlight with classic settings matches createSpotlight()") {
  PNG png(200, 120);
  for (unsigned x = 0; x < 200; x++) {
    for (unsigned y = 0; y < 120; y++) { png.getPixel(x, y) = uiuc::HSLAPixel{(double)x, 0.6, 0.5, 1}; }
  }
  PNG a = createSpotlight(png, 60, 40);
  PNG b = createSpotlight(png, 60.0, 40.0, 160.0, 0.8);
  REQUIRE(a == b);
  REQUIRE(a.getPixel(63, 44).l == Approx(png.getPixel(63, 44).l * 0.975));
}
