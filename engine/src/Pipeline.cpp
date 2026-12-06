/**
 * @file Pipeline.cpp
 * Parameter builders, manifest generation, pipeline parsing/running and
 * RGBA <-> HSLA conversion.
 */
#include <cmath>
#include <cstdlib>
#include <iomanip>
#include <sstream>

#include "Color.h"
#include "Engine.h"

namespace engine {

// ---------------------------------------------------------------------------
// Parameter builders
// ---------------------------------------------------------------------------

Param slider(const std::string& id, const std::string& label, double min, double max,
             double step, double def, const std::string& unit) {
  return Param{id, label, Widget::Slider, min, max, step, def, unit, {}};
}

Param hue(const std::string& id, const std::string& label, double min, double max, double def) {
  return Param{id, label, Widget::Hue, min, max, 1, def, "°", {}};
}

Param toggle(const std::string& id, const std::string& label, bool def) {
  return Param{id, label, Widget::Toggle, 0, 1, 1, def ? 1.0 : 0.0, "", {}};
}

Param select(const std::string& id, const std::string& label,
             const std::vector<std::string>& options, int def) {
  double max = options.empty() ? 0 : (double)options.size() - 1;
  return Param{id, label, Widget::Select, 0, max, 1, (double)def, "", options};
}

Param pointX(const std::string& id, const std::string& label, double def) {
  return Param{id, label, Widget::PointX, 0, 100, 0.1, def, "%", {}};
}

Param pointY(const std::string& id, const std::string& label, double def) {
  return Param{id, label, Widget::PointY, 0, 100, 0.1, def, "%", {}};
}

const Filter* findFilter(const std::string& id) {
  for (const Filter& f : registry()) {
    if (f.id == id) { return &f; }
  }
  return nullptr;
}

// ---------------------------------------------------------------------------
// Manifest (JSON)
// ---------------------------------------------------------------------------

namespace {

std::string jsonString(const std::string& s) {
  std::ostringstream o;
  o << '"';
  for (unsigned char c : s) {
    switch (c) {
      case '"':  o << "\\\""; break;
      case '\\': o << "\\\\"; break;
      case '\n': o << "\\n"; break;
      case '\r': o << "\\r"; break;
      case '\t': o << "\\t"; break;
      default:
        if (c < 0x20) {
          o << "\\u" << std::hex << std::setw(4) << std::setfill('0') << (int)c << std::dec;
        } else {
          o << c;  // UTF-8 bytes pass through unchanged
        }
    }
  }
  o << '"';
  return o.str();
}

std::string jsonNumber(double v) {
  std::ostringstream o;
  o << std::setprecision(10) << v;
  return o.str();
}

const char* widgetName(Widget w) {
  switch (w) {
    case Widget::Slider: return "slider";
    case Widget::Hue:    return "hue";
    case Widget::Toggle: return "toggle";
    case Widget::Select: return "select";
    case Widget::PointX: return "point-x";
    case Widget::PointY: return "point-y";
  }
  return "slider";
}

std::string trim(const std::string& s) {
  size_t a = s.find_first_not_of(" \t\r\n");
  if (a == std::string::npos) { return ""; }
  size_t b = s.find_last_not_of(" \t\r\n");
  return s.substr(a, b - a + 1);
}

std::vector<std::string> split(const std::string& s, char sep) {
  std::vector<std::string> parts;
  std::string cur;
  for (char c : s) {
    if (c == sep) {
      parts.push_back(cur);
      cur.clear();
    } else {
      cur += c;
    }
  }
  parts.push_back(cur);
  return parts;
}

bool parseValue(const std::string& text, double& out) {
  std::string t = trim(text);
  if (t == "true" || t == "on" || t == "yes") { out = 1; return true; }
  if (t == "false" || t == "off" || t == "no") { out = 0; return true; }
  if (t.empty()) { return false; }
  char* end = nullptr;
  out = std::strtod(t.c_str(), &end);
  return end != nullptr && *end == '\0' && std::isfinite(out);
}

}  // namespace

std::string manifestJSON() {
  std::ostringstream o;
  o << "{\"engine\":" << jsonString(ENGINE_NAME)
    << ",\"version\":" << jsonString(ENGINE_VERSION)
    << ",\"filters\":[";
  bool firstFilter = true;
  for (const Filter& f : registry()) {
    if (!firstFilter) { o << ','; }
    firstFilter = false;
    o << "{\"id\":" << jsonString(f.id)
      << ",\"name\":" << jsonString(f.name)
      << ",\"category\":" << jsonString(f.category)
      << ",\"description\":" << jsonString(f.description)
      << ",\"classic\":" << (f.classic ? "true" : "false")
      << ",\"params\":[";
    bool firstParam = true;
    for (const Param& p : f.params) {
      if (!firstParam) { o << ','; }
      firstParam = false;
      o << "{\"id\":" << jsonString(p.id)
        << ",\"label\":" << jsonString(p.label)
        << ",\"widget\":" << jsonString(widgetName(p.widget))
        << ",\"min\":" << jsonNumber(p.min)
        << ",\"max\":" << jsonNumber(p.max)
        << ",\"step\":" << jsonNumber(p.step)
        << ",\"default\":" << jsonNumber(p.def)
        << ",\"unit\":" << jsonString(p.unit);
      if (!p.options.empty()) {
        o << ",\"options\":[";
        for (size_t i = 0; i < p.options.size(); i++) {
          if (i) { o << ','; }
          o << jsonString(p.options[i]);
        }
        o << ']';
      }
      o << '}';
    }
    o << "]}";
  }
  o << "]}";
  return o.str();
}

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------

bool parsePipeline(const std::string& spec, std::vector<Op>& ops, std::string& error) {
  const size_t kMaxSpec = 20000, kMaxOps = 100;
  ops.clear();
  if (spec.size() > kMaxSpec) {
    error = "Pipeline spec is too long";
    return false;
  }
  for (const std::string& rawStep : split(spec, ';')) {
    std::string step = trim(rawStep);
    if (step.empty()) { continue; }

    size_t colon = step.find(':');
    std::string id = trim(step.substr(0, colon));
    const Filter* filter = findFilter(id);
    if (filter == nullptr) {
      error = "Unknown filter '" + id + "'";
      return false;
    }

    Op op{filter, {}};
    for (const Param& p : filter->params) { op.values.push_back(p.def); }

    if (colon != std::string::npos) {
      for (const std::string& rawArg : split(step.substr(colon + 1), ',')) {
        std::string arg = trim(rawArg);
        if (arg.empty()) { continue; }
        size_t eq = arg.find('=');
        if (eq == std::string::npos) {
          error = "Expected key=value in '" + arg + "' (filter '" + id + "')";
          return false;
        }
        std::string key = trim(arg.substr(0, eq));
        size_t index = filter->params.size();
        for (size_t i = 0; i < filter->params.size(); i++) {
          if (filter->params[i].id == key) { index = i; }
        }
        if (index == filter->params.size()) {
          error = "Filter '" + id + "' has no parameter '" + key + "'";
          return false;
        }
        double value;
        if (!parseValue(arg.substr(eq + 1), value)) {
          error = "Invalid value for '" + id + "." + key + "'";
          return false;
        }
        const Param& p = filter->params[index];
        value = clampd(value, p.min, p.max);
        if (p.widget == Widget::Toggle || p.widget == Widget::Select) { value = std::round(value); }
        op.values[index] = value;
      }
    }

    ops.push_back(op);
    if (ops.size() > kMaxOps) {
      error = "Too many steps in pipeline";
      return false;
    }
  }
  return true;
}

void runPipeline(PNG& image, const std::vector<Op>& ops, const Context& ctx) {
  for (const Op& op : ops) {
    if (image.width() == 0 || image.height() == 0) { return; }
    op.filter->apply(image, op.values.data(), ctx);
  }
}

// ---------------------------------------------------------------------------
// RGBA <-> HSLA
// ---------------------------------------------------------------------------

PNG fromRGBA(const uint8_t* rgba, unsigned width, unsigned height) {
  PNG image(width, height);
  for (unsigned y = 0; y < height; y++) {
    for (unsigned x = 0; x < width; x++) {
      const uint8_t* px = rgba + ((size_t)y * width + x) * 4;
      uiuc::HSLAPixel& p = image.getPixel(x, y);
      rgbToHsl(RGB{px[0] / 255.0, px[1] / 255.0, px[2] / 255.0}, p.h, p.s, p.l);
      p.a = px[3] / 255.0;
    }
  }
  return image;
}

void toRGBA(const PNG& image, uint8_t* rgba) {
  unsigned width = image.width(), height = image.height();
  for (unsigned y = 0; y < height; y++) {
    for (unsigned x = 0; x < width; x++) {
      const uiuc::HSLAPixel& p = image.getPixel(x, y);
      RGB c = hslToRgb(p.h, clamp01(p.s), clamp01(p.l));
      uint8_t* px = rgba + ((size_t)y * width + x) * 4;
      px[0] = (uint8_t)std::lround(clamp01(c.r) * 255.0);
      px[1] = (uint8_t)std::lround(clamp01(c.g) * 255.0);
      px[2] = (uint8_t)std::lround(clamp01(c.b) * 255.0);
      px[3] = (uint8_t)std::lround(clamp01(p.a) * 255.0);
    }
  }
}

}  // namespace engine
