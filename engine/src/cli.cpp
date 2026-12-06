/**
 * @file cli.cpp
 * Native command-line front end of the engine. The serverless backend
 * (api/process) runs this binary; it is also handy for local experiments:
 *
 *   ./engine/build/chromalab process ImageTransform/alma.png out.png \
 *       --ops "illinify;spotlight:x=50,y=25"
 */
#include <chrono>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <iterator>
#include <string>
#include <vector>

#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

#include "Engine.h"
#include "uiuc/lodepng/lodepng.h"

using namespace engine;

namespace {

const unsigned long long kMaxPixels = 50ULL * 1000 * 1000;

void usage() {
  std::cerr <<
    "ChromaLab " << ENGINE_VERSION << " - C++ image engine\n"
    "\n"
    "Usage:\n"
    "  chromalab manifest                  Print the filter manifest (JSON)\n"
    "  chromalab filters                   List filters and their parameters\n"
    "  chromalab process <in> <out> [opts] Run a pipeline on a PNG ('-' = stdin/stdout)\n"
    "\n"
    "Options for process:\n"
    "  --ops <spec>        e.g. \"grayscale;contrast:amount=30;spotlight:x=50,y=40\"\n"
    "  --scale <n>         size relative to the original image (default 1)\n"
    "  --stencil <file>    stencil PNG for the watermark filter\n"
    "  --meta              print timings as JSON on stderr (prefixed with @meta)\n";
}

bool readAll(const std::string& path, std::vector<unsigned char>& out) {
  if (path == "-") {
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
#endif
    out.assign(std::istreambuf_iterator<char>(std::cin), std::istreambuf_iterator<char>());
    return true;
  }
  std::ifstream in(path, std::ios::binary);
  if (!in) { return false; }
  out.assign(std::istreambuf_iterator<char>(in), std::istreambuf_iterator<char>());
  return true;
}

bool writeAll(const std::string& path, const std::vector<unsigned char>& data) {
  if (path == "-") {
#ifdef _WIN32
    _setmode(_fileno(stdout), _O_BINARY);
#endif
    std::cout.write((const char*)data.data(), data.size());
    std::cout.flush();
    return (bool)std::cout;
  }
  std::ofstream out(path, std::ios::binary);
  out.write((const char*)data.data(), data.size());
  return (bool)out;
}

bool decodePNG(const std::vector<unsigned char>& bytes, PNG& image, std::string& error) {
  unsigned w = 0, h = 0;
  lodepng::State inspect;
  unsigned err = lodepng_inspect(&w, &h, &inspect, bytes.data(), bytes.size());
  if (err) {
    error = std::string("Not a valid PNG: ") + lodepng_error_text(err);
    return false;
  }
  if ((unsigned long long)w * h > kMaxPixels) {
    error = "Image is too large (max 50 megapixels)";
    return false;
  }
  std::vector<unsigned char> rgba;
  err = lodepng::decode(rgba, w, h, bytes);
  if (err) {
    error = std::string("PNG decode error: ") + lodepng_error_text(err);
    return false;
  }
  image = fromRGBA(rgba.data(), w, h);
  return true;
}

double msSince(std::chrono::steady_clock::time_point t0) {
  return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
}

int fail(const std::string& message) {
  std::cerr << "error: " << message << std::endl;
  return 1;
}

int process(int argc, char** argv) {
  std::vector<std::string> positional;
  std::string spec, stencilPath;
  double scale = 1.0;
  bool meta = false;

  for (int i = 2; i < argc; i++) {
    std::string a = argv[i];
    auto next = [&](const char* name) -> std::string {
      if (i + 1 >= argc) { throw std::string("missing value for ") + name; }
      return argv[++i];
    };
    try {
      if (a == "--ops") { spec = next("--ops"); }
      else if (a == "--scale") { scale = std::stod(next("--scale")); }
      else if (a == "--stencil") { stencilPath = next("--stencil"); }
      else if (a == "--meta") { meta = true; }
      else if (a.size() > 1 && a[0] == '-' && a[1] == '-') { return fail("unknown option " + a); }
      else { positional.push_back(a); }
    } catch (const std::string& e) {
      return fail(e);
    } catch (...) {
      return fail("invalid value for " + a);
    }
  }
  if (positional.size() != 2) {
    usage();
    return 2;
  }
  if (!(scale > 0 && scale <= 1)) { return fail("--scale must be in (0, 1]"); }

  std::string error;
  std::vector<Op> ops;
  if (!parsePipeline(spec, ops, error)) { return fail(error); }

  auto t0 = std::chrono::steady_clock::now();
  std::vector<unsigned char> bytes;
  if (!readAll(positional[0], bytes)) { return fail("cannot read " + positional[0]); }
  PNG image;
  if (!decodePNG(bytes, image, error)) { return fail(error); }

  PNG stencil;
  if (!stencilPath.empty()) {
    std::vector<unsigned char> stencilBytes;
    if (!readAll(stencilPath, stencilBytes)) { return fail("cannot read " + stencilPath); }
    if (!decodePNG(stencilBytes, stencil, error)) { return fail("stencil: " + error); }
  }
  double decodeMs = msSince(t0);

  auto t1 = std::chrono::steady_clock::now();
  Context ctx;
  ctx.scale = scale;
  ctx.stencil = stencil.width() ? &stencil : nullptr;
  runPipeline(image, ops, ctx);
  double processMs = msSince(t1);

  auto t2 = std::chrono::steady_clock::now();
  std::vector<unsigned char> rgba((size_t)image.width() * image.height() * 4);
  toRGBA(image, rgba.data());
  std::vector<unsigned char> out;
  unsigned err = lodepng::encode(out, rgba, image.width(), image.height());
  if (err) { return fail(std::string("PNG encode error: ") + lodepng_error_text(err)); }
  double encodeMs = msSince(t2);

  if (!writeAll(positional[1], out)) { return fail("cannot write " + positional[1]); }

  if (meta) {
    std::cerr << "@meta {\"width\":" << image.width() << ",\"height\":" << image.height()
              << ",\"steps\":" << ops.size() << ",\"decodeMs\":" << decodeMs
              << ",\"processMs\":" << processMs << ",\"encodeMs\":" << encodeMs << "}"
              << std::endl;
  }
  return 0;
}

}  // namespace

int main(int argc, char** argv) {
  if (argc < 2) {
    usage();
    return 2;
  }
  std::string command = argv[1];
  if (command == "manifest") {
    std::cout << manifestJSON() << std::endl;
    return 0;
  }
  if (command == "version" || command == "--version") {
    std::cout << ENGINE_NAME << " " << ENGINE_VERSION << std::endl;
    return 0;
  }
  if (command == "filters") {
    for (const Filter& f : registry()) {
      std::cout << f.id << (f.classic ? "  [classic]" : "") << "\n    " << f.name << " - "
                << f.description << "\n";
      for (const Param& p : f.params) {
        std::cout << "    " << p.id << " = " << p.def << "  (" << p.min << ".." << p.max
                  << (p.unit.empty() ? "" : " " + p.unit) << ")\n";
      }
    }
    return 0;
  }
  if (command == "process") { return process(argc, argv); }
  usage();
  return 2;
}
