import { createCloudRenderer } from './cloudRenderer';
import type { EngineKind, Renderer } from './types';
import { createWasmRenderer, wasmAvailable } from './wasmRenderer';

const PREF_KEY = 'chromalab.engine';

export function preferredEngine(): EngineKind | null {
  const value = localStorage.getItem(PREF_KEY);
  return value === 'wasm' || value === 'cloud' ? value : null;
}

export function setPreferredEngine(kind: EngineKind) {
  localStorage.setItem(PREF_KEY, kind);
}

/**
 * Starts the C++ engine: WebAssembly in the browser when it has been built
 * (instant, private, no upload limits), otherwise the serverless API.
 */
export async function createRenderer(prefer: EngineKind | null = preferredEngine()): Promise<{
  renderer: Renderer;
  wasmReady: boolean;
}> {
  const hasWasm = await wasmAvailable();
  if (hasWasm && prefer !== 'cloud') {
    try {
      return { renderer: await createWasmRenderer(), wasmReady: true };
    } catch (err) {
      console.warn('WebAssembly engine failed to start, using the cloud engine instead.', err);
    }
  }
  return { renderer: await createCloudRenderer(), wasmReady: hasWasm };
}

/** Longest side of the interactive preview for each engine. */
export const PREVIEW_MAX_SIDE: Record<EngineKind, number> = { wasm: 1600, cloud: 1024 };
