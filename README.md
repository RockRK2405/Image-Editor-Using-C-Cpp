# ChromaLab: a C++ image editor for the web

ChromaLab is a browser-based photo editor. Every pixel is processed by C++
code: the original **ImageTransform** functions (Illinify, Spotlight,
Watermark, Grayscale) plus a larger engine built around them. The React
interface only shows the image and the controls.

- **20 filters** in 5 groups: Adjust, Color, Effects, Overlay, Transform.
  Filters marked *Original C++* call the functions in `ImageTransform/`.
- **Edits you can change later.** Filters stack as layers that you can
  reorder, hide, duplicate and tweak at any time. Undo/redo covers every change.
- **9 one-click presets** (Illini Pride, Noir, Vintage, Stage Light…), with
  thumbnails rendered by the engine.
- **On-canvas handles.** You place Spotlight by dragging it on the image.
- Before/after compare slider, live histogram, zoom and pan, drag-and-drop or
  paste to open, and export to PNG / JPEG / WebP at any scale.
- Works on desktop and on phones.

## How it works

```
                 ┌───────────────── C++ engine (engine/ + ImageTransform/) ─────────────────┐
                 │  20 filters · registry → JSON manifest · pipeline "illinify;blur:radius=4" │
                 └───────────────┬──────────────────────────────────────┬─────────────────┘
                     em++ (Emscripten)                         g++ (static binary)
                                 │                                      │
              public/engine/chromalab.wasm               bin/chromalab-linux-x64
                                 │                                      │
     Browser ─ Web Worker runs the engine locally         Vercel Function /api/process
               (instant, image never leaves the device)   spawns the binary per request
                                 └────────────── React UI (src/) ───────┘
                                      uses WebAssembly when it is built,
                                      otherwise calls the cloud API
```

The UI has no hard-coded list of filters. It reads the engine's **manifest**
(names, groups, parameters, ranges) and builds the sidebar and the sliders from
it. **A filter you add in C++ shows up in the editor on its own.**

## Project layout

```
ImageTransform/        Original C++ project (uiuc::PNG, HSLAPixel, illinify, spotlight, watermark)
engine/
  src/Registry.cpp     ← the list of filters (add yours here)
  src/Filters.h        filter declarations; implementations in src/filters/*.cpp
  src/Pipeline.cpp     manifest JSON, pipeline parser and runner
  src/cli.cpp          `chromalab` command-line tool (used by the API)
  src/wasm_api.cpp     functions exported to WebAssembly
  tests/               engine unit tests (Catch)
  Makefile, build-wasm.sh
bin/                   prebuilt static Linux binary + default watermark stencil
api/                   Vercel Functions: /api/health, /api/filters, /api/process
server/                request handlers shared by Vercel and the local dev server
src/                   React + TypeScript frontend
scripts/vercel-build.sh  build command used on Vercel
```

## Run it locally

Requirements: **Node.js 20+**, plus **g++ and make** if you change the C++ code.

```bash
npm install
```

```bash
npm run build:native
```

```bash
npm run dev
```

Open http://localhost:5173. The dev server also serves the `/api` routes, so
you don't need the Vercel CLI. `npm run build:native` compiles
`engine/build/chromalab`. Without it, the committed Linux x64 binary in
`bin/` is used, which only works on Linux x64.

Other scripts:

| Command | What it does |
| --- | --- |
| `npm run build:wasm` | Compile the engine to WebAssembly into `public/engine/` (requires Emscripten) |
| `npm run build:static` | Rebuild the committed static binary `bin/chromalab-linux-x64` |
| `npm run build:engine` | `build:native` + `build:wasm` |
| `npm run test:engine` | Run the engine tests and the original ImageTransform tests |
| `npm run typecheck` | Type-check the frontend and the server |
| `npm run build` | Production build of the frontend into `dist/` |

## Deploy to Vercel

1. Push this repository to GitHub.
2. In Vercel, **Add New → Project** and import the repository. `vercel.json`
   already sets the build command, the output directory and the functions, so
   keep the defaults and click **Deploy**.

   Or deploy from your terminal:

   ```bash
   npx vercel --prod
   ```

During the build, `scripts/vercel-build.sh`:

1. recompiles the C++ API binary from source if the build machine has `g++`.
   If it doesn't, or compilation fails, it deploys the committed
   `bin/chromalab-linux-x64`. That binary is statically linked, so it runs on
   Vercel either way. **If you change the C++ code, run
   `npm run build:static` and commit `bin/` so the fallback stays current.**
2. rebuilds the WebAssembly engine if Emscripten is available. Vercel doesn't
   have it, so the committed build in `public/engine/` is deployed.
3. builds the frontend with Vite.

The editor processes images **in the browser** with the WebAssembly engine,
at full resolution: nothing is uploaded. It falls back to the **server**
(`/api/process`) only if WebAssembly can't load. In that mode, previews are
rendered at up to 1024 px, and Vercel's 4.5 MB request limit applies, so the
app lowers the export size until the upload fits and tells you when it did.
Use the engine chip at the top right to switch between the two.

### Rebuild the WebAssembly engine

`public/engine/chromalab.mjs` and `chromalab.wasm` are committed. Rebuild them
whenever you change the C++ code. Install
[Emscripten](https://emscripten.org/docs/getting_started/downloads.html)
(macOS: `brew install emscripten`), then:

```bash
npm run build:wasm
```

```bash
git add public/engine && git commit -m "Rebuild WebAssembly engine"
```

If Emscripten isn't installed but Docker is, `build:wasm` uses the
`emscripten/emsdk` image instead.

## Add your own filter

There are three steps. The UI needs no changes.

**1. Write the function.** For example, in `engine/src/filters/color.cpp`,
using the same `uiuc::PNG` / `HSLAPixel` API as `ImageTransform.cpp`:

```cpp
// Tint every pixel towards one hue, keeping its lightness.
PNG duotone(PNG image, double hue, double amount) {
  for (unsigned x = 0; x < image.width(); x++)
    for (unsigned y = 0; y < image.height(); y++) {
      HSLAPixel& p = image.getPixel(x, y);
      p.h = hue;
      p.s = p.s * (1 - amount) + amount;
    }
  return image;
}
```

Declare it in `engine/src/Filters.h`:

```cpp
PNG duotone(PNG image, double hue, double amount);
```

**2. Register it** in the table in `engine/src/Registry.cpp`:

```cpp
{"duotone", "Duotone", "Color", "Tint the image with a single hue", false,
 {hue("hue", "Hue", 0, 360, 216), slider("amount", "Amount", 0, 100, 1, 60, "%")},
 [](PNG& img, const double* v, const Context&) {
   img = filters::duotone(std::move(img), v[0], v[1] / 100.0);
 }},
```

The available controls are `slider`, `hue`, `toggle`, `select`, and
`pointX`/`pointY`, which add a handle you can drag on the canvas. If a
parameter is a size in pixels, multiply it by `ctx.scale`: previews are
rendered smaller than the original image.

**3. Rebuild**, then restart `npm run dev`:

```bash
npm run build:native
```

Before you deploy, also run `npm run build:static` and `npm run build:wasm`,
and commit `bin/` and `public/engine/`. The browser and the server then run
the same filters.

## REST API

The same engine is available over HTTP. CORS is open.

| Endpoint | Description |
| --- | --- |
| `GET /api/health` | Engine version and status |
| `GET /api/filters` | The manifest: every filter with its parameters |
| `POST /api/process` | Run a pipeline on a PNG and return a PNG |

`POST /api/process` accepts either a raw PNG body (`Content-Type: image/png`)
with `?ops=` and `?scale=` in the query string, or `multipart/form-data` with
the fields `image`, `ops`, `scale` and an optional `stencil` PNG for the
watermark. The maximum upload is about 4.4 MB.

```bash
curl --data-binary @photo.png -H "Content-Type: image/png" \
  "https://<your-app>.vercel.app/api/process?ops=illinify;spotlight:x=50,y=30" -o out.png
```

A **pipeline** is a list of steps separated by `;`. Each step is
`filter:param=value,param=value`, and parameters you leave out use their
defaults:

```
grayscale;contrast:amount=30;vignette:amount=60,size=35;spotlight:x=50,y=40
```

Responses include `X-Image-Width`, `X-Image-Height`, `X-Process-Ms` and
`Server-Timing` headers. Errors come back as JSON `{ "error": "..." }`, with
status 400 for a bad pipeline, 413 for a file that is too large and 415 for a
file that isn't a PNG.

## Command line

```bash
engine/build/chromalab process photo.png out.png --ops "illinify;spotlight:x=40,y=35" --meta
```

```bash
engine/build/chromalab filters
```

Use `-` in place of a file name to read from stdin or write to stdout.

## Credits

The `ImageTransform/` folder is the original C++ project. Its notes on the
HSL color space, `uiuc::PNG` and the Illinify / Spotlight / Watermark
assignment are in [ImageTransform/README.md](ImageTransform/README.md).
PNG encoding and decoding uses [LodePNG](https://lodev.org/lodepng/).
