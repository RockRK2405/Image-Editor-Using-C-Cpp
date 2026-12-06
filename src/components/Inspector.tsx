/** Right-hand panel: histogram and the edit stack (one card per filter). */
import { Copy, Eye, EyeOff, GripVertical, Layers3, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';

import type { FilterDef, Layer, Manifest } from '../engine/types';
import { defaultValues } from '../engine/types';
import type { EditorAction } from '../state/editor';
import { newUid } from '../state/editor';
import { Histogram } from './Histogram';
import { FilterIcon } from './icons';
import { ParamList } from './ParamControls';

export interface StencilInfo {
  url: string;
  name: string;
  builtin: boolean;
}

interface Props {
  manifest: Manifest;
  layers: Layer[];
  selected: string | null;
  dispatch: React.Dispatch<EditorAction>;
  result: ImageData | null;
  stencil: StencilInfo | null;
  onUploadStencil(): void;
  onBuiltinStencil(): void;
  className?: string;
}

/** Filters that read the stencil image. */
const STENCIL_FILTERS = new Set(['watermark']);

function summary(filter: FilterDef, layer: Layer): string {
  if (filter.params.length !== 1) return '';
  const p = filter.params[0];
  const v = layer.values[p.id] ?? p.default;
  if (p.widget === 'select') return p.options?.[Math.round(v)] ?? '';
  if (p.widget === 'toggle') return v >= 0.5 ? 'On' : 'Off';
  return `${v > 0 && p.min < 0 ? '+' : ''}${v}${p.unit}`;
}

function StencilPicker({ stencil, onUpload, onBuiltin }: { stencil: StencilInfo | null; onUpload(): void; onBuiltin(): void }) {
  return (
    <div>
      <div className="control-row">
        <span className="control-label">Stencil</span>
      </div>
      <div className="stencil">
        <div className="stencil-thumb">{stencil && <img src={stencil.url} alt="" />}</div>
        <div className="stencil-info">
          <span className="hint" title={stencil?.name}>
            {stencil ? (stencil.builtin ? 'Built-in (overlay.png)' : stencil.name) : 'Loading…'}
          </span>
          <div className="row">
            <button type="button" className="btn btn-secondary" onClick={onUpload}>
              <Upload size={13} /> Upload
            </button>
            {stencil && !stencil.builtin && (
              <button type="button" className="btn btn-ghost" onClick={onBuiltin}>
                Use built-in
              </button>
            )}
          </div>
        </div>
      </div>
      <p className="hint" style={{ margin: '8px 0 0' }}>
        White areas of the stencil lighten the photo.
      </p>
    </div>
  );
}

export function Inspector({
  manifest,
  layers,
  selected,
  dispatch,
  result,
  stencil,
  onUploadStencil,
  onBuiltinStencil,
  className = '',
}: Props) {
  const filters = new Map(manifest.filters.map((f) => [f.id, f]));
  const [armed, setArmed] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ uid: string; after: boolean } | null>(null);

  const onDrop = () => {
    if (dragging && dropTarget && dragging !== dropTarget.uid) {
      const from = layers.findIndex((l) => l.uid === dragging);
      let to = layers.findIndex((l) => l.uid === dropTarget.uid) + (dropTarget.after ? 1 : 0);
      if (from < to) to--;
      dispatch({ type: 'move', uid: dragging, to });
    }
    setDragging(null);
    setDropTarget(null);
    setArmed(null);
  };

  return (
    <aside className={`inspector ${className}`}>
      <div className="panel-header">
        <span className="panel-title">Histogram</span>
      </div>
      <Histogram image={result} />

      <div className="panel-header">
        <span className="panel-title">
          Edits {layers.length > 0 && <span className="badge num">{layers.length}</span>}
        </span>
      </div>

      <div className="panel-scroll" style={{ paddingTop: 0 }}>
        {layers.length === 0 ? (
          <div className="inspector-empty">
            <Layers3 size={28} />
            <div>
              <strong style={{ color: 'var(--text-2)' }}>No edits yet</strong>
              <br />
              Pick a filter or a preset to start. Edits stack from top to bottom and are fully non-destructive.
            </div>
          </div>
        ) : (
          <div className="layers" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
            {layers.map((layer) => {
              const filter = filters.get(layer.filterId);
              if (!filter) return null;
              const isSelected = selected === layer.uid;
              const classes = [
                'layer',
                isSelected && 'selected',
                !layer.enabled && 'disabled',
                dragging === layer.uid && 'dragging',
                dropTarget?.uid === layer.uid && (dropTarget.after ? 'drop-after' : 'drop-before'),
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <div
                  key={layer.uid}
                  className={classes}
                  draggable={armed === layer.uid}
                  onDragStart={(e) => {
                    setDragging(layer.uid);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', layer.uid);
                  }}
                  onDragEnd={() => {
                    setDragging(null);
                    setDropTarget(null);
                    setArmed(null);
                  }}
                  onDragOver={(e) => {
                    if (!dragging) return;
                    e.preventDefault();
                    const rect = e.currentTarget.getBoundingClientRect();
                    setDropTarget({ uid: layer.uid, after: e.clientY > rect.top + rect.height / 2 });
                  }}
                >
                  <div
                    className="layer-head"
                    onClick={() => dispatch({ type: 'select', uid: isSelected ? null : layer.uid })}
                  >
                    <span
                      className="grip"
                      title="Drag to reorder"
                      onPointerDown={() => setArmed(layer.uid)}
                      onPointerUp={() => setArmed(null)}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <GripVertical size={15} />
                    </span>
                    <span className="layer-icon">
                      <FilterIcon id={filter.id} size={15} />
                    </span>
                    <span className="layer-name">
                      {filter.name}
                      <span className="layer-summary num">{summary(filter, layer)}</span>
                    </span>
                    <span className="layer-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="icon-btn sm"
                        title={layer.enabled ? 'Hide this edit' : 'Show this edit'}
                        aria-label={layer.enabled ? 'Hide' : 'Show'}
                        onClick={() => dispatch({ type: 'toggle', uid: layer.uid })}
                      >
                        {layer.enabled ? <Eye size={15} /> : <EyeOff size={15} />}
                      </button>
                      <button
                        type="button"
                        className="icon-btn sm"
                        title="Remove"
                        aria-label="Remove"
                        onClick={() => dispatch({ type: 'remove', uid: layer.uid })}
                      >
                        <Trash2 size={15} />
                      </button>
                    </span>
                  </div>

                  {isSelected && (
                    <div className="layer-body">
                      <div className="layer-desc">
                        {filter.description}
                        {filter.classic && (
                          <>
                            {' '}
                            <span className="badge classic" title="One of the original ImageTransform.cpp functions">
                              Original C++
                            </span>
                          </>
                        )}
                      </div>
                      {STENCIL_FILTERS.has(filter.id) && (
                        <StencilPicker stencil={stencil} onUpload={onUploadStencil} onBuiltin={onBuiltinStencil} />
                      )}
                      <ParamList
                        params={filter.params}
                        values={layer.values}
                        events={{
                          onChange: (param, value, record) =>
                            dispatch({ type: 'set', uid: layer.uid, param, value, record }),
                          onCheckpoint: () => dispatch({ type: 'checkpoint' }),
                        }}
                      />
                      <div className="layer-footer">
                        <button
                          type="button"
                          className="btn btn-ghost"
                          disabled={filter.params.length === 0}
                          onClick={() => dispatch({ type: 'reset', uid: layer.uid, values: defaultValues(filter) })}
                        >
                          <RotateCcw size={13} /> Reset
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => dispatch({ type: 'duplicate', uid: layer.uid, newUid: newUid() })}
                        >
                          <Copy size={13} /> Duplicate
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="inspector-footer">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={layers.length === 0}
          onClick={() => dispatch({ type: 'replace', layers: [] })}
        >
          <RotateCcw size={15} /> Reset all
        </button>
      </div>
    </aside>
  );
}
