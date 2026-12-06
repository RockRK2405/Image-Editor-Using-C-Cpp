/// <reference lib="webworker" />
/**
 * Web Worker hosting the C++ engine compiled to WebAssembly
 * (public/engine/chromalab.mjs + .wasm, built by engine/build-wasm.sh).
 * Running it off the main thread keeps the UI smooth during renders.
 */

interface EngineModule {
  HEAPU8: Uint8Array;
  _cl_version(): number;
  _cl_manifest(): number;
  _cl_alloc(bytes: number): number;
  _cl_free(ptr: number): void;
  _cl_last_error(): number;
  _cl_result_width(): number;
  _cl_result_height(): number;
  _cl_set_stencil(ptr: number, width: number, height: number): number;
  _cl_process(ptr: number, width: number, height: number, spec: number, scale: number): number;
}

type WorkerRequest =
  | { id: number; type: 'init'; url: string }
  | { id: number; type: 'setSource'; key: string; width: number; height: number; buffer: ArrayBuffer }
  | { id: number; type: 'deleteSource'; key: string }
  | { id: number; type: 'setStencil'; width: number; height: number; buffer: ArrayBuffer | null }
  | { id: number; type: 'render'; key: string; spec: string; scale: number };

interface Source {
  pixels: Uint8Array;
  width: number;
  height: number;
}

const scope = self as unknown as DedicatedWorkerGlobalScope;
const sources = new Map<string, Source>();
let moduleUrl = '';
let engine: EngineModule | null = null;
let stencil: Source | null = null;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// Pointers are unsigned 32-bit; `>>> 0` keeps addresses above 2 GB positive.
const ptr = (p: number) => p >>> 0;

function readString(m: EngineModule, p: number): string {
  const heap = m.HEAPU8;
  let end = ptr(p);
  while (heap[end] !== 0) end++;
  return decoder.decode(heap.subarray(ptr(p), end));
}

function writeString(m: EngineModule, text: string): number {
  const bytes = encoder.encode(text);
  const p = ptr(m._cl_alloc(bytes.length + 1));
  m.HEAPU8.set(bytes, p);
  m.HEAPU8[p + bytes.length] = 0;
  return p;
}

function copyIn(m: EngineModule, pixels: Uint8Array): number {
  const p = ptr(m._cl_alloc(pixels.length));
  if (p === 0) throw new Error('Out of memory');
  m.HEAPU8.set(pixels, p);
  return p;
}

async function loadEngine(): Promise<EngineModule> {
  if (engine) return engine;
  const factory = (await import(/* @vite-ignore */ moduleUrl)).default as (
    options: object,
  ) => Promise<EngineModule>;
  const m = await factory({
    locateFile: (file: string) => new URL(file, moduleUrl).href,
    print: () => {},
    printErr: (text: string) => console.warn('[engine]', text),
  });
  if (stencil) applyStencil(m, stencil);
  engine = m;
  return m;
}

function applyStencil(m: EngineModule, s: Source | null) {
  if (!s) {
    m._cl_set_stencil(0, 0, 0);
    return;
  }
  const p = copyIn(m, s.pixels);
  m._cl_set_stencil(p, s.width, s.height);
  m._cl_free(p);
}

async function handle(msg: WorkerRequest): Promise<{ result: unknown; transfer?: Transferable[] }> {
  switch (msg.type) {
    case 'init': {
      moduleUrl = msg.url;
      const m = await loadEngine();
      return {
        result: { version: readString(m, m._cl_version()), manifest: readString(m, m._cl_manifest()) },
      };
    }
    case 'setSource':
      sources.set(msg.key, { pixels: new Uint8Array(msg.buffer), width: msg.width, height: msg.height });
      return { result: true };
    case 'deleteSource':
      sources.delete(msg.key);
      return { result: true };
    case 'setStencil': {
      stencil = msg.buffer
        ? { pixels: new Uint8Array(msg.buffer), width: msg.width, height: msg.height }
        : null;
      applyStencil(await loadEngine(), stencil);
      return { result: true };
    }
    case 'render': {
      const source = sources.get(msg.key);
      if (!source) throw new Error(`Unknown source "${msg.key}"`);
      const m = await loadEngine();
      const input = copyIn(m, source.pixels); // freed by cl_process
      const spec = writeString(m, msg.spec);
      const t0 = performance.now();
      let out: number;
      try {
        out = ptr(m._cl_process(input, source.width, source.height, spec, msg.scale));
      } finally {
        m._cl_free(spec);
      }
      const ms = performance.now() - t0;
      if (out === 0) throw new Error(readString(m, m._cl_last_error()) || 'Render failed');
      const width = m._cl_result_width();
      const height = m._cl_result_height();
      const pixels = new Uint8ClampedArray(width * height * 4);
      pixels.set(m.HEAPU8.subarray(out, out + pixels.length));
      m._cl_free(out);
      return { result: { width, height, ms, buffer: pixels.buffer }, transfer: [pixels.buffer] };
    }
  }
}

scope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  try {
    const { result, transfer } = await handle(msg);
    scope.postMessage({ id: msg.id, ok: true, result }, transfer ?? []);
  } catch (err) {
    // A WebAssembly trap (e.g. out of memory) leaves the instance unusable:
    // drop it and instantiate a fresh one on the next request.
    if (err instanceof WebAssembly.RuntimeError || String(err).includes('Aborted')) engine = null;
    scope.postMessage({ id: msg.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};

export {};
