/** "Under the hood": engine selection, architecture, API docs and shortcuts. */
import { Check, Cloud, Copy, Cpu, LoaderCircle, TriangleAlert, X, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { EngineKind, Manifest } from '../engine/types';

interface Props {
  open: boolean;
  onClose(): void;
  engine: EngineKind;
  wasmReady: boolean;
  switching: boolean;
  onSwitch(kind: EngineKind): void;
  manifest: Manifest;
  lastRenderMs: number | null;
}

function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <pre className="code">
      {code}
      <button
        type="button"
        className="icon-btn sm copy-btn"
        aria-label="Copy"
        onClick={() => {
          void navigator.clipboard?.writeText(code);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />}
      </button>
    </pre>
  );
}

export function EngineDialog({ open, onClose, engine, wasmReady, switching, onSwitch, manifest, lastRenderMs }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const origin = location.origin;
  const classic = manifest.filters.filter((f) => f.classic).length;

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog wide" role="dialog" aria-modal="true" aria-labelledby="engine-title">
        <div className="dialog-head">
          <div>
            <h2 id="engine-title">Under the hood</h2>
            <p>
              {manifest.engine} {manifest.version} — one C++ code base, compiled for the browser and the server.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="dialog-body">
          <div className="stats">
            <div className="stat">
              <b className="num">{manifest.filters.length}</b>
              <span>filters in the C++ registry</span>
            </div>
            <div className="stat">
              <b className="num">{classic}</b>
              <span>original ImageTransform functions</span>
            </div>
            <div className="stat">
              <b className="num">{lastRenderMs === null ? '—' : `${Math.round(lastRenderMs)} ms`}</b>
              <span>last preview render</span>
            </div>
          </div>

          <div>
            <h3 className="section-title">Processing engine</h3>
            <div className="engine-options">
              <button
                type="button"
                className={`engine-option${engine === 'wasm' ? ' active' : ''}`}
                disabled={!wasmReady || switching}
                onClick={() => onSwitch('wasm')}
              >
                <span className="title">
                  <Zap size={16} color="var(--green)" /> In your browser
                </span>
                <span className="desc">
                  C++ compiled to WebAssembly. Instant previews, private (nothing is uploaded), full-resolution export.
                </span>
                {!wasmReady && (
                  <span className="desc" style={{ color: 'var(--amber)' }}>
                    Not built yet — run <code>npm run build:wasm</code>.
                  </span>
                )}
              </button>
              <button
                type="button"
                className={`engine-option${engine === 'cloud' ? ' active' : ''}`}
                disabled={switching}
                onClick={() => onSwitch('cloud')}
              >
                <span className="title">
                  <Cloud size={16} color="var(--blue)" /> On the server
                  {switching && <LoaderCircle size={14} className="spin" />}
                </span>
                <span className="desc">
                  Native C++ binary in a Vercel Function (<code>/api/process</code>). Works everywhere; uploads are limited
                  to ~4.4 MB.
                </span>
              </button>
            </div>
          </div>

          <div className="arch">
            <div className="arch-node core">
              <strong>
                <Cpu size={13} style={{ verticalAlign: -2 }} /> C++ engine
              </strong>
              <span>ImageTransform.cpp · uiuc::PNG / HSLAPixel · filter registry</span>
            </div>
            <div className="arch-node">
              <strong>Emscripten → WebAssembly</strong>
              <span>Web Worker in the browser</span>
            </div>
            <div className="arch-arrow">or</div>
            <div className="arch-node">
              <strong>g++ → native binary</strong>
              <span>Vercel Function /api</span>
            </div>
          </div>

          {!wasmReady && (
            <div className="notice warn">
              <TriangleAlert size={16} />
              <span>
                The WebAssembly build isn't deployed yet, so edits are rendered by the server. Install Emscripten, run{' '}
                <code>npm run build:wasm</code> and commit <code>public/engine/</code> for instant in-browser editing.
              </span>
            </div>
          )}

          <div>
            <h3 className="section-title">REST API</h3>
            <CodeBlock
              code={`# List filters and their parameters
curl ${origin}/api/filters

# Run a pipeline on a PNG
curl --data-binary @photo.png -H "Content-Type: image/png" \\
  "${origin}/api/process?ops=illinify;spotlight:x=50,y=30" -o out.png`}
            />
          </div>

          <div>
            <h3 className="section-title">Keyboard shortcuts</h3>
            <div className="shortcut-list">
              <span>Undo / redo</span>
              <span>
                <kbd>Ctrl</kbd>
                <kbd>Z</kbd> / <kbd>Ctrl</kbd>
                <kbd>Shift</kbd>
                <kbd>Z</kbd>
              </span>
              <span>Compare before / after</span>
              <span>
                <kbd>\</kbd>
              </span>
              <span>Open · export</span>
              <span>
                <kbd>Ctrl</kbd>
                <kbd>O</kbd> · <kbd>Ctrl</kbd>
                <kbd>E</kbd>
              </span>
              <span>Fit · 100% · zoom</span>
              <span>
                <kbd>0</kbd> · <kbd>1</kbd> · <kbd>+</kbd>
                <kbd>−</kbd>
              </span>
              <span>Remove selected edit</span>
              <span>
                <kbd>Del</kbd>
              </span>
              <span>Pan when zoomed</span>
              <span>
                <kbd>Space</kbd> + drag
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
