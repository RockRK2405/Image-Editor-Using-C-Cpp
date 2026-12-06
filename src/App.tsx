import { Download, ImagePlus, LoaderCircle, Redo2, TriangleAlert, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';

import sampleUrl from '../ImageTransform/alma.png';
import builtinStencilUrl from '../ImageTransform/overlay.png';
import { EmptyState } from './components/EmptyState';
import { EngineDialog } from './components/EngineDialog';
import { ExportDialog, type ExportOptions } from './components/ExportDialog';
import { Logo } from './components/icons';
import { Inspector, type StencilInfo } from './components/Inspector';
import { pointParams } from './components/ParamControls';
import { Sidebar, type LibraryTab } from './components/Sidebar';
import { Stage, type PointHandle, type Zoom } from './components/Stage';
import { Toasts, useToasts } from './components/Toasts';
import { CLOUD_MAX_UPLOAD, UploadTooLargeError, createCloudRenderer } from './engine/cloudRenderer';
import { PREVIEW_MAX_SIDE, createRenderer, setPreferredEngine } from './engine/renderer';
import { buildSpec, defaultValues, type EngineKind, type Layer, type Manifest, type Renderer } from './engine/types';
import { createWasmRenderer } from './engine/wasmRenderer';
import {
  downloadBlob,
  fitWithin,
  formatBytes,
  imageDataToBlob,
  loadImage,
  toImageData,
  urlToBlob,
  type LoadedImage,
} from './lib/image';
import { PRESETS, type Preset } from './lib/presets';
import { editorReducer, initialEditorState, newUid } from './state/editor';

interface Preview {
  data: ImageData;
  /** Preview size relative to the edited image (passed to the engine as `scale`). */
  scale: number;
  /** The renderer this preview was uploaded to. */
  renderer: Renderer;
}

interface Stencil extends StencilInfo {
  image: ImageData;
}

const MIME: Record<ExportOptions['format'], 'image/png' | 'image/jpeg' | 'image/webp'> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

function presetLayers(preset: Preset, manifest: Manifest): Layer[] {
  const filters = new Map(manifest.filters.map((f) => [f.id, f]));
  return preset.steps
    .filter(([id]) => filters.has(id))
    .map(([id, values]) => ({
      uid: newUid(),
      filterId: id,
      enabled: true,
      values: { ...defaultValues(filters.get(id)!), ...values },
    }));
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, '') || 'image';
}

export default function App() {
  // ── Engine ────────────────────────────────────────────────────────────
  const [renderer, setRenderer] = useState<Renderer | null>(null);
  const [wasmReady, setWasmReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);

  // ── Document ──────────────────────────────────────────────────────────
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [loadingImage, setLoadingImage] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [thumb, setThumb] = useState<Preview | null>(null);
  const [stencil, setStencil] = useState<Stencil | null>(null);
  const [stencilVersion, setStencilVersion] = useState(0);
  const [editor, dispatch] = useReducer(editorReducer, initialEditorState);

  // ── Rendering ─────────────────────────────────────────────────────────
  const [result, setResult] = useState<ImageData | null>(null);
  const [renderMs, setRenderMs] = useState<number | null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [presetThumbs, setPresetThumbs] = useState<Record<string, ImageData>>({});

  // ── UI ────────────────────────────────────────────────────────────────
  const [compare, setCompare] = useState(false);
  const [zoom, setZoom] = useState<Zoom>('fit');
  const [libraryTab, setLibraryTab] = useState<LibraryTab>('filters');
  const [mobilePanel, setMobilePanel] = useState<'library' | 'edits'>('library');
  const [exportOpen, setExportOpen] = useState(false);
  const [engineOpen, setEngineOpen] = useState(false);
  const [fileDrag, setFileDrag] = useState(false);
  const { toasts, push } = useToasts();
  const fileInput = useRef<HTMLInputElement>(null);
  const stencilInput = useRef<HTMLInputElement>(null);

  const manifest = renderer?.manifest ?? null;
  const layers = editor.present;

  // Start the engine: WebAssembly if it has been built, otherwise the API.
  useEffect(() => {
    let cancelled = false;
    createRenderer()
      .then(({ renderer: r, wasmReady: w }) => {
        if (cancelled) return r.dispose();
        setRenderer(r);
        setWasmReady(w);
      })
      .catch((err) => !cancelled && setBootError(errorMessage(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  // ── Stencil (watermark) ───────────────────────────────────────────────
  const loadStencil = useCallback(
    async (blob: Blob, name: string, builtin: boolean) => {
      try {
        const loaded = await loadImage(blob, name);
        const size = fitWithin(loaded.width, loaded.height, 2048);
        const data = toImageData(loaded.bitmap, size.width, size.height);
        loaded.bitmap.close();
        const url = builtin ? builtinStencilUrl : URL.createObjectURL(blob);
        setStencil((previous) => {
          if (previous && !previous.builtin) URL.revokeObjectURL(previous.url);
          return { image: data, url, name, builtin };
        });
      } catch (err) {
        push(`Could not load the stencil: ${errorMessage(err)}`, 'error');
      }
    },
    [push],
  );

  const loadBuiltinStencil = useCallback(async () => {
    await loadStencil(await urlToBlob(builtinStencilUrl), 'overlay.png', true);
  }, [loadStencil]);

  useEffect(() => {
    void loadBuiltinStencil();
  }, [loadBuiltinStencil]);

  useEffect(() => {
    if (!renderer || !stencil) return;
    let current = true;
    renderer
      .setStencil(stencil.image)
      .then(() => current && setStencilVersion((v) => v + 1))
      .catch((err) => current && push(errorMessage(err), 'error'));
    return () => {
      current = false;
    };
  }, [renderer, stencil, push]);

  // ── Sources: a preview for editing and a thumbnail for presets ────────
  useEffect(() => {
    if (!renderer || !image) return;
    let current = true;
    const p = fitWithin(image.width, image.height, PREVIEW_MAX_SIDE[renderer.kind]);
    const t = fitWithin(image.width, image.height, 240);
    const previewData = toImageData(image.bitmap, p.width, p.height);
    const thumbData = toImageData(image.bitmap, t.width, t.height);
    Promise.all([renderer.setSource('preview', previewData), renderer.setSource('thumb', thumbData)])
      .then(() => {
        if (!current) return;
        setPreview({ data: previewData, scale: p.width / image.width, renderer });
        setThumb({ data: thumbData, scale: t.width / image.width, renderer });
      })
      .catch((err) => {
        if (!current) return;
        push(
          err instanceof UploadTooLargeError ? 'This image is too large for the server engine.' : errorMessage(err),
          'error',
        );
      });
    return () => {
      current = false;
    };
  }, [renderer, image, push]);

  // ── Render loop: always renders the latest state, never queues stale work ─
  const spec = useMemo(() => (manifest ? buildSpec(layers, manifest) : ''), [layers, manifest]);
  const job = useRef<{ preview: Preview; spec: string } | null>(null);
  const busy = useRef(false);

  const pump = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setRendering(true);
    while (job.current) {
      const { preview: p, spec: s } = job.current;
      job.current = null;
      if (!s) {
        setResult(p.data);
        setRenderMs(null);
        setRenderError(null);
        continue;
      }
      try {
        const r = await p.renderer.render('preview', s, p.scale);
        setResult(r.image);
        setRenderMs(r.ms);
        setRenderError(null);
      } catch (err) {
        setRenderError(errorMessage(err));
      }
    }
    busy.current = false;
    setRendering(false);
  }, []);

  useEffect(() => {
    if (!preview || preview.renderer !== renderer) return;
    job.current = { preview, spec };
    void pump();
  }, [preview, renderer, spec, stencilVersion, pump]);

  // ── Preset thumbnails, rendered by the engine on a small copy ─────────
  useEffect(() => {
    if (!thumb || thumb.renderer !== renderer || !manifest) return;
    let current = true;
    setPresetThumbs({});
    (async () => {
      for (const preset of PRESETS) {
        try {
          const s = buildSpec(presetLayers(preset, manifest), manifest);
          const r = await thumb.renderer.render('thumb', s, thumb.scale);
          if (!current) return;
          setPresetThumbs((all) => ({ ...all, [preset.id]: r.image }));
        } catch {
          // a missing thumbnail is not worth an error message
        }
      }
    })();
    return () => {
      current = false;
    };
  }, [thumb, renderer, manifest, stencilVersion]);

  const activePreset = useMemo(() => {
    if (!manifest) return null;
    if (layers.length === 0) return 'original';
    return PRESETS.find((p) => buildSpec(presetLayers(p, manifest), manifest) === spec)?.id ?? null;
  }, [manifest, layers.length, spec]);

  // ── Actions ───────────────────────────────────────────────────────────
  const openBlob = useCallback(
    async (blob: Blob, name: string) => {
      setLoadingImage(true);
      try {
        const loaded = await loadImage(blob, name);
        setImage((previous) => {
          previous?.bitmap.close();
          return loaded;
        });
        setPreview(null);
        setThumb(null);
        setResult(null);
        setRenderMs(null);
        setRenderError(null);
        setZoom('fit');
        if (loaded.originalWidth !== loaded.width) {
          push(`Large photo resized to ${loaded.width} × ${loaded.height} for editing.`, 'info');
        }
      } catch (err) {
        push(errorMessage(err), 'error');
      } finally {
        setLoadingImage(false);
      }
    },
    [push],
  );

  const openSample = useCallback(async () => {
    try {
      await openBlob(await urlToBlob(sampleUrl), 'alma.png');
    } catch (err) {
      push(errorMessage(err), 'error');
    }
  }, [openBlob, push]);

  const addFilter = useCallback(
    (id: string) => {
      const filter = manifest?.filters.find((f) => f.id === id);
      if (!filter) return;
      dispatch({ type: 'add', layer: { uid: newUid(), filterId: id, enabled: true, values: defaultValues(filter) } });
      setMobilePanel('edits');
    },
    [manifest],
  );

  const applyPreset = useCallback(
    (preset: Preset | null) => {
      if (!manifest) return;
      dispatch({ type: 'replace', layers: preset ? presetLayers(preset, manifest) : [] });
    },
    [manifest],
  );

  const switchEngine = useCallback(
    async (kind: EngineKind) => {
      if (!renderer || renderer.kind === kind) return;
      setSwitching(true);
      try {
        const next = kind === 'wasm' ? await createWasmRenderer() : await createCloudRenderer();
        setPreferredEngine(kind);
        renderer.dispose();
        setRenderer(next);
        push(kind === 'wasm' ? 'Now rendering in your browser (WebAssembly).' : 'Now rendering on the server.', 'success');
      } catch (err) {
        push(`Could not switch engines: ${errorMessage(err)}`, 'error');
      } finally {
        setSwitching(false);
      }
    },
    [renderer, push],
  );

  const exportImage = useCallback(
    async (options: ExportOptions) => {
      if (!renderer || !image) return;
      try {
        let width = Math.max(1, Math.round(image.width * options.scale));
        let height = Math.max(1, Math.round(image.height * options.scale));
        let source = toImageData(image.bitmap, width, height);
        let output = source;
        let note = '';
        if (spec) {
          for (let attempt = 0; ; attempt++) {
            try {
              await renderer.setSource('export', source);
              break;
            } catch (err) {
              if (!(err instanceof UploadTooLargeError) || attempt >= 6) throw err;
              const f = Math.sqrt(CLOUD_MAX_UPLOAD / err.size) * 0.92;
              width = Math.max(1, Math.round(width * f));
              height = Math.max(1, Math.round(height * f));
              source = toImageData(image.bitmap, width, height);
              note = ' (reduced to fit the server upload limit)';
            }
          }
          try {
            output = (await renderer.render('export', spec, width / image.width)).image;
          } finally {
            renderer.deleteSource('export');
          }
        }
        const blob = await imageDataToBlob(output, MIME[options.format], options.quality);
        const ext = options.format === 'jpeg' ? 'jpg' : options.format;
        downloadBlob(blob, `${options.filename}.${ext}`);
        push(`Exported ${output.width} × ${output.height} ${ext.toUpperCase()} · ${formatBytes(blob.size)}${note}`, 'success');
      } catch (err) {
        push(`Export failed: ${errorMessage(err)}`, 'error');
        throw err;
      }
    },
    [renderer, image, spec, push],
  );

  // ── Global input: shortcuts, drag & drop, paste ───────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable;
      const isRange = target instanceof HTMLInputElement && target.type === 'range';
      const isText = isInput && !isRange;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'o') {
        e.preventDefault();
        fileInput.current?.click();
        return;
      }
      if (exportOpen || engineOpen) return;
      if (mod && key === 'e') {
        e.preventDefault();
        if (image) setExportOpen(true);
        return;
      }
      if (isText) return;
      if (mod && key === 'z') {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' });
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        dispatch({ type: 'redo' });
        return;
      }
      if (mod || e.altKey || !image) return;
      if (e.key === '\\') setCompare((c) => !c);
      else if (e.key === '0') setZoom('fit');
      else if (e.key === '1') setZoom(1);
      else if (e.key === 'Escape') dispatch({ type: 'select', uid: null });
      else if ((e.key === 'Delete' || e.key === 'Backspace') && !isInput && editor.selected) {
        e.preventDefault();
        dispatch({ type: 'remove', uid: editor.selected });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exportOpen, engineOpen, image, editor.selected]);

  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setFileDrag(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setFileDrag(false);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setFileDrag(false);
      const file = e.dataTransfer?.files[0];
      if (file) void openBlob(file, file.name);
    };
    const paste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      if (!file) return;
      e.preventDefault();
      void openBlob(file, file.name || 'pasted-image.png');
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
      window.removeEventListener('paste', paste);
    };
  }, [openBlob]);

  // ── On-canvas handle for filters with a position (e.g. Spotlight) ─────
  const point: PointHandle | null = useMemo(() => {
    const layer = layers.find((l) => l.uid === editor.selected);
    const filter = layer && manifest?.filters.find((f) => f.id === layer.filterId);
    const pair = filter && pointParams(filter.params);
    if (!layer || !pair || !layer.enabled) return null;
    const [px, py] = pair;
    return {
      x: layer.values[px.id] ?? px.default,
      y: layer.values[py.id] ?? py.default,
      onMove: (x, y, record) => {
        dispatch({ type: 'set', uid: layer.uid, param: px.id, value: x, record });
        dispatch({ type: 'set', uid: layer.uid, param: py.id, value: y, record: false });
      },
      onCheckpoint: () => dispatch({ type: 'checkpoint' }),
    };
  }, [layers, editor.selected, manifest]);

  const outputSize = useMemo(() => {
    if (!image) return null;
    if (result && preview && result.width === preview.data.height && result.height === preview.data.width && result.width !== result.height) {
      return { width: image.height, height: image.width };
    }
    return { width: image.width, height: image.height };
  }, [image, result, preview]);

  // ── Boot screens ──────────────────────────────────────────────────────
  if (bootError) {
    return (
      <div className="boot">
        <div className="boot-card">
          <TriangleAlert size={34} color="var(--amber)" />
          <h2>The C++ engine could not start</h2>
          <p>{bootError}</p>
          <p>
            For local development, build the engine with <code>npm run build:native</code> (or{' '}
            <code>npm run build:wasm</code>) and reload.
          </p>
        </div>
      </div>
    );
  }

  if (!renderer || !manifest) {
    return (
      <div className="boot">
        <div className="boot-card">
          <Logo className="brand-mark" />
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <LoaderCircle size={16} className="spin" /> Starting the C++ engine…
          </span>
        </div>
      </div>
    );
  }

  const selectMobile = (panel: 'filters' | 'presets' | 'edits') => {
    if (panel === 'edits') setMobilePanel('edits');
    else {
      setMobilePanel('library');
      setLibraryTab(panel);
    }
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo className="brand-mark" />
          <div>
            <div className="brand-name">ChromaLab</div>
            <div className="brand-sub">C++ image editor</div>
          </div>
        </div>

        <div className="topbar-center">
          {image && (
            <div className="doc-pill">
              <strong title={image.name}>{image.name}</strong>
              <span className="sep" />
              <span className="num">
                {image.width} × {image.height}
              </span>
              <span className="sep hide-md" />
              <span className="hide-md">
                {layers.length} edit{layers.length === 1 ? '' : 's'}
              </span>
            </div>
          )}
        </div>

        <div className="topbar-actions">
          <button
            type="button"
            className="icon-btn"
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            disabled={editor.past.length === 0}
            onClick={() => dispatch({ type: 'undo' })}
          >
            <Undo2 size={18} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
            disabled={editor.future.length === 0}
            onClick={() => dispatch({ type: 'redo' })}
          >
            <Redo2 size={18} />
          </button>
          <span className="divider-v hide-sm" />
          <button type="button" className="btn btn-ghost hide-sm" onClick={() => fileInput.current?.click()}>
            <ImagePlus size={16} /> Open
          </button>
          <button
            type="button"
            className="engine-chip"
            onClick={() => setEngineOpen(true)}
            title="Engine details, API and shortcuts"
          >
            <span className={`dot ${renderer.kind}${rendering ? ' busy' : ''}`} />
            <span>
              C++<span className="hide-sm">{renderer.kind === 'wasm' ? ' · WebAssembly' : ' · Server'}</span>
            </span>
          </button>
          <button type="button" className="btn btn-primary" disabled={!image} onClick={() => setExportOpen(true)}>
            <Download size={16} />
            <span className="hide-sm">Export</span>
          </button>
        </div>
      </header>

      <Sidebar
        className={mobilePanel === 'library' ? 'mobile-visible' : ''}
        manifest={manifest}
        tab={libraryTab}
        onTab={setLibraryTab}
        hasImage={!!image}
        onAddFilter={addFilter}
        presets={PRESETS}
        presetThumbs={presetThumbs}
        originalThumb={thumb?.data ?? null}
        activePreset={activePreset}
        onApplyPreset={applyPreset}
      />

      <Stage
        result={result}
        original={preview?.data ?? null}
        outputSize={outputSize}
        engine={renderer.kind}
        rendering={rendering}
        renderMs={renderMs}
        error={renderError}
        compare={compare}
        onToggleCompare={() => setCompare((c) => !c)}
        zoom={zoom}
        onZoom={setZoom}
        point={point}
      >
        {!image &&
          (loadingImage ? (
            <div className="boot-card" style={{ margin: 'auto' }}>
              <LoaderCircle size={22} className="spin" /> Loading image…
            </div>
          ) : (
            <EmptyState
              onOpen={() => fileInput.current?.click()}
              onSample={openSample}
              onDropFile={(file) => void openBlob(file, file.name)}
              loading={loadingImage}
              filterCount={manifest.filters.length}
            />
          ))}
        {image && !preview && (
          <div className="boot-card" style={{ margin: 'auto' }}>
            <LoaderCircle size={22} className="spin" /> Preparing preview…
          </div>
        )}
      </Stage>

      <nav className="mobile-tabs" role="tablist">
        {(['filters', 'presets', 'edits'] as const).map((panel) => {
          const active = panel === 'edits' ? mobilePanel === 'edits' : mobilePanel === 'library' && libraryTab === panel;
          return (
            <button
              key={panel}
              type="button"
              role="tab"
              aria-selected={active}
              className={`panel-tab${active ? ' active' : ''}`}
              onClick={() => selectMobile(panel)}
            >
              {panel === 'filters' ? 'Filters' : panel === 'presets' ? 'Presets' : `Edits${layers.length ? ` (${layers.length})` : ''}`}
            </button>
          );
        })}
      </nav>

      <Inspector
        className={mobilePanel === 'edits' ? 'mobile-visible' : ''}
        manifest={manifest}
        layers={layers}
        selected={editor.selected}
        dispatch={dispatch}
        result={result}
        stencil={stencil}
        onUploadStencil={() => stencilInput.current?.click()}
        onBuiltinStencil={() => void loadBuiltinStencil()}
      />

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void openBlob(file, file.name);
          e.target.value = '';
        }}
      />
      <input
        ref={stencilInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void loadStencil(file, file.name, false);
          e.target.value = '';
        }}
      />

      {image && (
        <ExportDialog
          open={exportOpen}
          onClose={() => setExportOpen(false)}
          onExport={exportImage}
          baseName={baseName(image.name)}
          size={outputSize ?? { width: image.width, height: image.height }}
          engine={renderer.kind}
          downscaledFrom={
            image.originalWidth !== image.width ? { width: image.originalWidth, height: image.originalHeight } : null
          }
        />
      )}

      <EngineDialog
        open={engineOpen}
        onClose={() => setEngineOpen(false)}
        engine={renderer.kind}
        wasmReady={wasmReady}
        switching={switching}
        onSwitch={(kind) => void switchEngine(kind)}
        manifest={manifest}
        lastRenderMs={renderMs}
      />

      {fileDrag && (
        <div className="drop-overlay">
          <div className="drop-overlay-box">
            <ImagePlus size={36} />
            Drop to open
          </div>
        </div>
      )}

      <Toasts toasts={toasts} />
    </div>
  );
}
