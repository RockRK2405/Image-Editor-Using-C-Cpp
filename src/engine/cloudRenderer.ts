import { blobToImageData, imageDataToBlob } from '../lib/image';
import type { Manifest, RenderResult, Renderer } from './types';

const API = `${import.meta.env.BASE_URL}api`;

/** Vercel Functions accept request bodies up to 4.5 MB. */
export const CLOUD_MAX_UPLOAD = 4_300_000;

export class UploadTooLargeError extends Error {
  constructor(
    message: string,
    /** Size of the encoded PNG that was too large, in bytes. */
    readonly size: number,
  ) {
    super(message);
  }
}

async function apiError(res: Response): Promise<Error> {
  try {
    const body = await res.json();
    if (body?.error) return new Error(body.error);
  } catch {
    // not JSON
  }
  return new Error(`Server error ${res.status}`);
}

/** Runs the native C++ engine through the serverless API (/api/process). */
export async function createCloudRenderer(): Promise<Renderer> {
  const res = await fetch(`${API}/filters`);
  if (!res.ok) throw await apiError(res);
  const manifest = (await res.json()) as Manifest;

  // PNGs are encoded once per source and re-sent with every render.
  const sources = new Map<string, Promise<Blob>>();
  let stencil: Promise<Blob> | null = null;

  return {
    kind: 'cloud',
    manifest,
    async setSource(key, image) {
      const png = imageDataToBlob(image, 'image/png');
      sources.set(key, png);
      const { size } = await png;
      if (size > CLOUD_MAX_UPLOAD) {
        sources.delete(key);
        throw new UploadTooLargeError('Image is too large to send to the server engine', size);
      }
    },
    deleteSource(key) {
      sources.delete(key);
    },
    async setStencil(image) {
      stencil = image ? imageDataToBlob(image, 'image/png') : null;
      await stencil;
    },
    async render(key, spec, scale): Promise<RenderResult> {
      const source = sources.get(key);
      if (!source) throw new Error(`Unknown source "${key}"`);
      const form = new FormData();
      form.append('image', await source, 'image.png');
      form.append('ops', spec);
      form.append('scale', String(Math.min(1, scale)));
      if (stencil && /(^|;)watermark\b/.test(spec)) form.append('stencil', await stencil, 'stencil.png');

      const t0 = performance.now();
      const response = await fetch(`${API}/process`, { method: 'POST', body: form });
      if (!response.ok) throw await apiError(response);
      const image = await blobToImageData(await response.blob());
      return { image, ms: performance.now() - t0 };
    },
    dispose() {
      sources.clear();
    },
  };
}
