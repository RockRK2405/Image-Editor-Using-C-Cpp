/** The canvas area: zoom/pan, before/after comparison and on-image handles. */
import { Cloud, Columns2, LoaderCircle, Maximize, MoveHorizontal, TriangleAlert, Zap, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { EngineKind } from '../engine/types';
import { ImageDataCanvas } from './ImageDataCanvas';

export type Zoom = 'fit' | number;

const ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 1, 1.5, 2, 3, 4, 6, 8];

export interface PointHandle {
  x: number; // 0..100
  y: number; // 0..100
  onMove(x: number, y: number, record: boolean): void;
  onCheckpoint(): void;
}

interface Props {
  result: ImageData | null;
  original: ImageData | null;
  outputSize: { width: number; height: number } | null;
  engine: EngineKind;
  rendering: boolean;
  renderMs: number | null;
  error: string | null;
  compare: boolean;
  onToggleCompare(): void;
  zoom: Zoom;
  onZoom(zoom: Zoom): void;
  point: PointHandle | null;
  children?: React.ReactNode;
}

function useSize(ref: React.RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

export function Stage({
  result,
  original,
  outputSize,
  engine,
  rendering,
  renderMs,
  error,
  compare,
  onToggleCompare,
  zoom,
  onZoom,
  point,
  children,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const holderRef = useRef<HTMLDivElement>(null);
  const viewport = useSize(viewportRef);
  const [split, setSplit] = useState(50);
  const [dragging, setDragging] = useState<'point' | 'split' | 'pan' | null>(null);
  const panStart = useRef({ x: 0, y: 0, left: 0, top: 0 });
  const spaceDown = useRef(false);

  const image = result ?? original;
  const fitScale = image
    ? Math.min(2, (viewport.width - 64) / image.width, (viewport.height - 120) / image.height)
    : 1;
  const scale = Math.max(0.02, zoom === 'fit' ? fitScale : zoom);

  // Ctrl/Cmd + wheel zooms; needs a non-passive listener to prevent page zoom.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !image) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0025);
      onZoom(Math.min(8, Math.max(0.05, scale * factor)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [image, scale, onZoom]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement)) spaceDown.current = true;
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceDown.current = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const relative = (e: React.PointerEvent) => {
    const rect = holderRef.current!.getBoundingClientRect();
    return {
      x: Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100)),
      y: Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100)),
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const vp = viewportRef.current!;
    const canPan = vp.scrollWidth > vp.clientWidth || vp.scrollHeight > vp.clientHeight;
    if (e.button === 1 || (e.button === 0 && spaceDown.current && canPan)) {
      setDragging('pan');
      panStart.current = { x: e.clientX, y: e.clientY, left: vp.scrollLeft, top: vp.scrollTop };
    } else if (e.button !== 0) {
      return;
    } else if (target.closest('.compare-divider')) {
      setDragging('split');
    } else if (point && holderRef.current?.contains(target)) {
      setDragging('point');
      point.onCheckpoint();
      const p = relative(e);
      point.onMove(Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, false);
    } else if (canPan) {
      setDragging('pan');
      panStart.current = { x: e.clientX, y: e.clientY, left: vp.scrollLeft, top: vp.scrollTop };
    } else {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    if (dragging === 'pan') {
      const vp = viewportRef.current!;
      vp.scrollLeft = panStart.current.left - (e.clientX - panStart.current.x);
      vp.scrollTop = panStart.current.top - (e.clientY - panStart.current.y);
    } else if (dragging === 'split') {
      setSplit(relative(e).x);
    } else if (dragging === 'point' && point) {
      const p = relative(e);
      point.onMove(Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, false);
    }
  };

  const zoomBy = (direction: 1 | -1) => {
    const next =
      direction > 0 ? ZOOM_STEPS.find((z) => z > scale + 0.001) : [...ZOOM_STEPS].reverse().find((z) => z < scale - 0.001);
    onZoom(next ?? (direction > 0 ? 8 : 0.1));
  };

  useEffect(() => {
    if (!image) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || (t instanceof HTMLInputElement && t.type !== 'range')) return;
      if (e.key === '+' || e.key === '=') zoomBy(1);
      else if (e.key === '-' || e.key === '_') zoomBy(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const width = image ? Math.round(image.width * scale) : 0;
  const height = image ? Math.round(image.height * scale) : 0;

  return (
    <main className="stage">
      <div
        ref={viewportRef}
        className={`viewport${dragging === 'pan' ? ' panning' : ''}`}
        onPointerDown={image ? onPointerDown : undefined}
        onPointerMove={onPointerMove}
        onPointerUp={() => setDragging(null)}
        onPointerCancel={() => setDragging(null)}
      >
        {image ? (
          <div
            ref={holderRef}
            className={`canvas-holder${point ? ' pickable' : ''}`}
            style={{ width, height, margin: 'auto' }}
          >
            <ImageDataCanvas image={result ?? original} />
            {compare && original && (
              <>
                <div className="compare-layer" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
                  <ImageDataCanvas image={original} style={{ objectFit: 'contain', background: '#0b0c10' }} />
                </div>
                <span className="compare-label" style={{ left: 12 }}>
                  Before
                </span>
                <span className="compare-label" style={{ right: 12 }}>
                  After
                </span>
                <div className="compare-divider" style={{ left: `${split}%` }}>
                  <span className="compare-knob">
                    <MoveHorizontal size={16} />
                  </span>
                </div>
              </>
            )}
            {point && !compare && (
              <span
                className={`point-handle${dragging === 'point' ? ' dragging' : ''}`}
                style={{ left: `${point.x}%`, top: `${point.y}%` }}
                title="Drag to move"
              />
            )}
          </div>
        ) : (
          children
        )}
      </div>

      {image && (
        <>
          <div className={`render-indicator${rendering ? ' visible' : ''}`} aria-live="polite">
            <LoaderCircle size={14} className="spin" />
            {engine === 'cloud' ? 'Rendering on the server…' : 'Rendering…'}
          </div>

          {error && (
            <div className="stage-error" role="alert">
              <TriangleAlert size={16} /> {error}
            </div>
          )}

          <div className="stage-hud">
            <button type="button" className="icon-btn sm" onClick={() => zoomBy(-1)} title="Zoom out (−)" aria-label="Zoom out">
              <ZoomOut size={15} />
            </button>
            <button type="button" className="btn btn-ghost hud-text num" style={{ height: 28 }} onClick={() => onZoom(1)} title="Actual preview size (1)">
              {Math.round(scale * 100)}%
            </button>
            <button type="button" className="icon-btn sm" onClick={() => zoomBy(1)} title="Zoom in (+)" aria-label="Zoom in">
              <ZoomIn size={15} />
            </button>
            <button
              type="button"
              className={`icon-btn sm${zoom === 'fit' ? ' active' : ''}`}
              onClick={() => onZoom('fit')}
              title="Fit to screen (0)"
              aria-label="Fit to screen"
            >
              <Maximize size={14} />
            </button>
            <span className="hud-sep" />
            <button
              type="button"
              className={`icon-btn sm${compare ? ' active' : ''}`}
              onClick={onToggleCompare}
              title="Compare before / after (\)"
              aria-label="Compare before and after"
              aria-pressed={compare}
            >
              <Columns2 size={15} />
            </button>
            {outputSize && (
              <>
                <span className="hud-sep hide-sm" />
                <span className="hud-text num hide-sm">
                  {outputSize.width} × {outputSize.height}
                </span>
              </>
            )}
            {renderMs !== null && (
              <>
                <span className="hud-sep" />
                <span
                  className="hud-text num"
                  title={engine === 'wasm' ? 'Time spent in the C++ engine (WebAssembly)' : 'Round trip to the C++ API'}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                >
                  {engine === 'wasm' ? <Zap size={12} color="var(--green)" /> : <Cloud size={12} color="var(--blue)" />}
                  {renderMs < 10 ? renderMs.toFixed(1) : Math.round(renderMs)} ms
                </span>
              </>
            )}
          </div>
        </>
      )}
    </main>
  );
}
