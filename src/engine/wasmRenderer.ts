import type { Manifest, RenderResult, Renderer } from './types';

/** URL of the Emscripten module produced by engine/build-wasm.sh. */
export const WASM_MODULE_URL = new URL(
  `${import.meta.env.BASE_URL}engine/chromalab.mjs`,
  location.href,
).href;

interface Pending {
  resolve: (value: any) => void;
  reject: (reason: Error) => void;
}

/** Checks that the WebAssembly build is deployed before spinning up a worker. */
export async function wasmAvailable(): Promise<boolean> {
  if (typeof WebAssembly !== 'object') return false;
  try {
    const res = await fetch(WASM_MODULE_URL, { method: 'HEAD', cache: 'no-cache' });
    const type = res.headers.get('content-type') ?? '';
    return res.ok && /javascript|ecmascript/.test(type);
  } catch {
    return false;
  }
}

export async function createWasmRenderer(): Promise<Renderer> {
  const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
  const pending = new Map<number, Pending>();
  let nextId = 1;

  worker.onmessage = (event) => {
    const { id, ok, result, error } = event.data;
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if (ok) p.resolve(result);
    else p.reject(new Error(error));
  };
  worker.onerror = (event) => {
    const err = new Error(event.message || 'Engine worker crashed');
    pending.forEach((p) => p.reject(err));
    pending.clear();
  };

  function call<T>(message: object, transfer: Transferable[] = []): Promise<T> {
    const id = nextId++;
    return new Promise<T>((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker.postMessage({ ...message, id }, transfer);
    });
  }

  let manifest: Manifest;
  try {
    const info = await call<{ manifest: string }>({ type: 'init', url: WASM_MODULE_URL });
    manifest = JSON.parse(info.manifest) as Manifest;
  } catch (err) {
    worker.terminate();
    throw err;
  }

  return {
    kind: 'wasm',
    manifest,
    async setSource(key, image) {
      const copy = image.data.slice();
      await call({ type: 'setSource', key, width: image.width, height: image.height, buffer: copy.buffer }, [
        copy.buffer,
      ]);
    },
    deleteSource(key) {
      void call({ type: 'deleteSource', key });
    },
    async setStencil(image) {
      if (!image) {
        await call({ type: 'setStencil', width: 0, height: 0, buffer: null });
        return;
      }
      const copy = image.data.slice();
      await call({ type: 'setStencil', width: image.width, height: image.height, buffer: copy.buffer }, [
        copy.buffer,
      ]);
    },
    async render(key, spec, scale): Promise<RenderResult> {
      const r = await call<{ width: number; height: number; ms: number; buffer: ArrayBuffer }>({
        type: 'render',
        key,
        spec,
        scale,
      });
      return { image: new ImageData(new Uint8ClampedArray(r.buffer), r.width, r.height), ms: r.ms };
    },
    dispose() {
      worker.terminate();
    },
  };
}
