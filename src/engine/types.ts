/** Types mirroring the manifest produced by engine/src/Pipeline.cpp (manifestJSON). */

export type Widget = 'slider' | 'hue' | 'toggle' | 'select' | 'point-x' | 'point-y';

export interface ParamDef {
  id: string;
  label: string;
  widget: Widget;
  min: number;
  max: number;
  step: number;
  default: number;
  unit: string;
  options?: string[];
}

export interface FilterDef {
  id: string;
  name: string;
  category: string;
  description: string;
  /** One of the original ImageTransform functions (grayscale, illinify, spotlight, watermark). */
  classic: boolean;
  params: ParamDef[];
}

export interface Manifest {
  engine: string;
  version: string;
  filters: FilterDef[];
}

/** One step of the user's edit stack. */
export interface Layer {
  uid: string;
  filterId: string;
  enabled: boolean;
  values: Record<string, number>;
}

export type EngineKind = 'wasm' | 'cloud';

export interface RenderResult {
  image: ImageData;
  /** Time spent in the C++ engine (WebAssembly) or the whole round trip (cloud). */
  ms: number;
}

export interface Renderer {
  readonly kind: EngineKind;
  readonly manifest: Manifest;
  /** Stores an image under `key` so it can be rendered repeatedly without re-sending it. */
  setSource(key: string, image: ImageData): Promise<void>;
  deleteSource(key: string): void;
  /** Stencil used by the watermark filter. */
  setStencil(image: ImageData | null): Promise<void>;
  /** Runs a pipeline spec on a stored source. `scale` = source size / original size. */
  render(key: string, spec: string, scale: number): Promise<RenderResult>;
  dispose(): void;
}

function formatValue(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

/** Builds the pipeline spec understood by the C++ engine, e.g. "grayscale;blur:radius=4". */
export function buildSpec(layers: Layer[], manifest: Manifest): string {
  const byId = new Map(manifest.filters.map((f) => [f.id, f]));
  return layers
    .filter((layer) => layer.enabled && byId.has(layer.filterId))
    .map((layer) => {
      const filter = byId.get(layer.filterId)!;
      const args = filter.params
        .map((p) => `${p.id}=${formatValue(layer.values[p.id] ?? p.default)}`)
        .join(',');
      return args ? `${layer.filterId}:${args}` : layer.filterId;
    })
    .join(';');
}

export function defaultValues(filter: FilterDef): Record<string, number> {
  return Object.fromEntries(filter.params.map((p) => [p.id, p.default]));
}
