import { Download, Info, LoaderCircle, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { EngineKind } from '../engine/types';

export type ExportFormat = 'png' | 'jpeg' | 'webp';

export interface ExportOptions {
  format: ExportFormat;
  quality: number; // 0..1
  scale: number; // 0..1 of the original size
  filename: string;
}

interface Props {
  open: boolean;
  onClose(): void;
  onExport(options: ExportOptions): Promise<void>;
  baseName: string;
  size: { width: number; height: number };
  engine: EngineKind;
  downscaledFrom: { width: number; height: number } | null;
}

const FORMATS: { id: ExportFormat; label: string }[] = [
  { id: 'png', label: 'PNG' },
  { id: 'jpeg', label: 'JPEG' },
  { id: 'webp', label: 'WebP' },
];

const SCALES = [1, 0.75, 0.5, 0.25];

export function ExportDialog({ open, onClose, onExport, baseName, size, engine, downscaledFrom }: Props) {
  const [format, setFormat] = useState<ExportFormat>('png');
  const [quality, setQuality] = useState(92);
  const [scale, setScale] = useState(1);
  const [filename, setFilename] = useState(baseName);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setFilename(`${baseName}-edited`);
  }, [open, baseName]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const width = Math.round(size.width * scale);
  const height = Math.round(size.height * scale);
  const lossy = format !== 'png';

  const run = async () => {
    setBusy(true);
    try {
      await onExport({ format, quality: quality / 100, scale, filename: filename.trim() || 'image' });
      onClose();
    } catch {
      // the caller reports the error
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="export-title">
        <div className="dialog-head">
          <div>
            <h2 id="export-title">Export image</h2>
            <p>Your edit stack is re-rendered by the C++ engine at full quality.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={busy} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="dialog-body">
          <div>
            <span className="field-label">Format</span>
            <div className="segmented">
              {FORMATS.map((f) => (
                <button key={f.id} type="button" className={format === f.id ? 'active' : ''} onClick={() => setFormat(f.id)}>
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {lossy && (
            <div>
              <div className="control-row">
                <span className="field-label" style={{ margin: 0 }}>
                  Quality
                </span>
                <span className="control-value num">{quality}%</span>
              </div>
              <input
                type="range"
                className="range"
                min={40}
                max={100}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                style={{ '--fill': `${((quality - 40) / 60) * 100}%`, '--zero': '0%' } as React.CSSProperties}
                aria-label="Quality"
              />
            </div>
          )}

          <div>
            <span className="field-label">Size</span>
            <div className="segmented">
              {SCALES.map((s) => (
                <button key={s} type="button" className={scale === s ? 'active' : ''} onClick={() => setScale(s)}>
                  {s * 100}%
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="field-label" htmlFor="export-name">
              File name
            </label>
            <div className="input-suffix">
              <input id="export-name" className="text-input" value={filename} onChange={(e) => setFilename(e.target.value)} />
              <span>.{format === 'jpeg' ? 'jpg' : format}</span>
            </div>
          </div>

          <div className="export-summary">
            <span>
              Output <strong className="num">{width} × {height}</strong>
            </span>
            <span>{engine === 'wasm' ? 'Rendered in your browser' : 'Rendered on the server'}</span>
          </div>

          {engine === 'cloud' && (
            <div className="notice">
              <Info size={16} />
              <span>
                The server engine accepts uploads up to ~4.4 MB, so very large images are exported at the largest size that
                fits. Build the WebAssembly engine for unlimited full-resolution exports.
              </span>
            </div>
          )}
          {downscaledFrom && (
            <div className="notice warn">
              <Info size={16} />
              <span>
                The original ({downscaledFrom.width} × {downscaledFrom.height}) was resized to {size.width} × {size.height} on
                import to stay within browser memory limits.
              </span>
            </div>
          )}
        </div>

        <div className="dialog-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={run} disabled={busy}>
            {busy ? <LoaderCircle size={16} className="spin" /> : <Download size={16} />}
            {busy ? 'Rendering…' : 'Export'}
          </button>
        </div>
      </div>
    </div>
  );
}
