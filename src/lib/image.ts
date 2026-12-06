/** Browser-side image I/O: decoding uploads, resizing and encoding exports. */

/** Larger photos are downscaled on import so full-resolution exports stay within memory. */
export const MAX_EDIT_PIXELS = 16_000_000;

export interface LoadedImage {
  bitmap: ImageBitmap;
  width: number;
  height: number;
  name: string;
  /** Size of the uploaded file before any downscaling. */
  originalWidth: number;
  originalHeight: number;
}

function createCanvas(width: number, height: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function context2d(canvas: OffscreenCanvas | HTMLCanvasElement) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as
    | OffscreenCanvasRenderingContext2D
    | CanvasRenderingContext2D
    | null;
  if (!ctx) throw new Error('Canvas 2D is not available');
  return ctx;
}

/** Fits (width, height) inside a box with the given longest side, never upscaling. */
export function fitWithin(width: number, height: number, maxSide: number) {
  const s = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * s)), height: Math.max(1, Math.round(height * s)) };
}

async function decode(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    // Some formats (e.g. SVG) can't go through createImageBitmap(blob): use an <img>.
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      await img.decode();
      return await createImageBitmap(img);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

export async function loadImage(blob: Blob, name = 'image'): Promise<LoadedImage> {
  if (blob.type && !blob.type.startsWith('image/')) throw new Error('That file is not an image');
  let bitmap: ImageBitmap;
  try {
    bitmap = await decode(blob);
  } catch {
    throw new Error('This image format is not supported by your browser');
  }
  const originalWidth = bitmap.width;
  const originalHeight = bitmap.height;
  const pixels = originalWidth * originalHeight;
  if (pixels > MAX_EDIT_PIXELS) {
    const s = Math.sqrt(MAX_EDIT_PIXELS / pixels);
    const width = Math.floor(originalWidth * s);
    const height = Math.floor(originalHeight * s);
    const resized = await createImageBitmap(bitmap, {
      resizeWidth: width,
      resizeHeight: height,
      resizeQuality: 'high',
    });
    bitmap.close();
    bitmap = resized;
  }
  return { bitmap, width: bitmap.width, height: bitmap.height, name, originalWidth, originalHeight };
}

/** Draws an image into an ImageData of the requested size (high-quality resampling). */
export function toImageData(source: CanvasImageSource, width: number, height: number): ImageData {
  const canvas = createCanvas(width, height);
  const ctx = context2d(canvas);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height);
}

export async function blobToImageData(blob: Blob): Promise<ImageData> {
  const bitmap = await createImageBitmap(blob);
  try {
    return toImageData(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

export async function imageDataToBlob(
  image: ImageData,
  type: 'image/png' | 'image/jpeg' | 'image/webp',
  quality?: number,
): Promise<Blob> {
  const canvas = createCanvas(image.width, image.height);
  const ctx = context2d(canvas);
  if (type === 'image/jpeg') {
    // JPEG has no alpha: composite onto white instead of black.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, image.width, image.height);
    const layer = createCanvas(image.width, image.height);
    context2d(layer).putImageData(image, 0, 0);
    ctx.drawImage(layer, 0, 0);
  } else {
    ctx.putImageData(image, 0, 0);
  }
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality });
  return new Promise((resolve, reject) =>
    (canvas as HTMLCanvasElement).toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Encoding failed'))),
      type,
      quality,
    ),
  );
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function urlToBlob(url: string): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url}`);
  return res.blob();
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
