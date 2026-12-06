/**
 * HTTP API of the C++ engine, written against the Web-standard Request/Response
 * so the same code runs as Vercel Functions (api/*.ts) and inside the Vite
 * dev server (server/dev-plugin.ts).
 *
 *   GET  /api/health    engine status
 *   GET  /api/filters   filter manifest (JSON)
 *   POST /api/process   run a pipeline on a PNG, returns a PNG
 */
import { EngineError, engineBinary, engineManifest, engineVersion, processPng } from './engine.js';

/** Vercel rejects request bodies above 4.5 MB; keep local dev consistent. */
export const MAX_UPLOAD_BYTES = 4_400_000;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Expose-Headers':
    'X-Image-Width, X-Image-Height, X-Process-Ms, X-Total-Ms, Server-Timing',
};

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS, ...headers },
  });
}

function errorResponse(err: unknown): Response {
  if (err instanceof EngineError) return json({ error: err.message }, err.userError ? 400 : 500);
  console.error(err);
  return json({ error: 'Internal error' }, 500);
}

function isPng(bytes: Uint8Array): boolean {
  return PNG_SIGNATURE.every((b, i) => bytes[i] === b);
}

function preflight(): Response {
  return new Response(null, { status: 204, headers: CORS });
}

export async function handleHealth(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return preflight();
  try {
    await engineBinary();
    return json({ ok: true, engine: await engineVersion(), runtime: `node ${process.version}` });
  } catch (err) {
    return json({ ok: false, error: (err as Error).message }, 503);
  }
}

export async function handleFilters(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return preflight();
  if (request.method !== 'GET') return json({ error: 'Use GET' }, 405);
  try {
    return new Response(await engineManifest(), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=3600',
        ...CORS,
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}

/**
 * POST /api/process
 *
 * Either a raw PNG body:
 *   curl --data-binary @photo.png -H "Content-Type: image/png" \
 *        "https://<app>/api/process?ops=grayscale;vignette:amount=60" -o out.png
 * or multipart/form-data with fields: image (PNG), ops, scale, stencil (PNG, optional).
 */
export async function handleProcess(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return preflight();
  if (request.method !== 'POST') {
    return json({ error: 'Use POST with a PNG body. See /api/filters for the available filters.' }, 405);
  }

  const started = performance.now();
  const url = new URL(request.url);
  let ops = url.searchParams.get('ops') ?? '';
  let scaleText = url.searchParams.get('scale');
  let image: Uint8Array | null = null;
  let stencil: Uint8Array | null = null;

  const declaredLength = Number(request.headers.get('content-length') ?? 0);
  if (declaredLength > MAX_UPLOAD_BYTES * 2) {
    return json({ error: 'Upload is too large (max 4.4 MB)' }, 413);
  }

  try {
    const contentType = request.headers.get('content-type') ?? '';
    if (contentType.startsWith('multipart/form-data')) {
      const form = await request.formData();
      const file = form.get('image');
      if (file instanceof Blob) image = new Uint8Array(await file.arrayBuffer());
      const stencilFile = form.get('stencil');
      if (stencilFile instanceof Blob && stencilFile.size > 0) {
        stencil = new Uint8Array(await stencilFile.arrayBuffer());
      }
      const formOps = form.get('ops');
      if (typeof formOps === 'string') ops = formOps;
      const formScale = form.get('scale');
      if (typeof formScale === 'string') scaleText = formScale;
    } else {
      image = new Uint8Array(await request.arrayBuffer());
    }
  } catch {
    return json({ error: 'Could not read the request body' }, 400);
  }

  if (!image || image.byteLength === 0) {
    return json({ error: 'Send a PNG image as the request body or as the "image" form field' }, 400);
  }
  const uploadBytes = image.byteLength + (stencil?.byteLength ?? 0);
  if (uploadBytes > MAX_UPLOAD_BYTES) {
    return json({ error: 'Upload is too large (max 4.4 MB)' }, 413);
  }
  if (!isPng(image) || (stencil && !isPng(stencil))) {
    return json({ error: 'Only PNG images are supported' }, 415);
  }
  if (ops.length > 4000 || /[^\w\s.:;,=+-]/.test(ops)) {
    return json({ error: 'Invalid "ops" pipeline spec' }, 400);
  }

  let scale: number | undefined;
  if (scaleText !== null && scaleText !== '') {
    scale = Number(scaleText);
    if (!(scale > 0 && scale <= 1)) return json({ error: '"scale" must be in (0, 1]' }, 400);
  }

  try {
    const { png, meta } = await processPng(image, ops, { scale, stencil });
    const totalMs = performance.now() - started;
    return new Response(new Uint8Array(png), {
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'no-store',
        'X-Image-Width': String(meta.width),
        'X-Image-Height': String(meta.height),
        'X-Process-Ms': meta.processMs.toFixed(1),
        'X-Total-Ms': totalMs.toFixed(1),
        'Server-Timing': `decode;dur=${meta.decodeMs.toFixed(1)}, process;dur=${meta.processMs.toFixed(1)}, encode;dur=${meta.encodeMs.toFixed(1)}`,
        ...CORS,
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}

/** Route table used by the local dev server. */
export const routes: Record<string, (request: Request) => Promise<Response>> = {
  '/api/health': handleHealth,
  '/api/filters': handleFilters,
  '/api/process': handleProcess,
};
