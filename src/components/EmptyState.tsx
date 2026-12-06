import { Cpu, ImagePlus, Layers3, Sparkles, Upload } from 'lucide-react';
import { useState } from 'react';

interface Props {
  onOpen(): void;
  onSample(): void;
  onDropFile(file: File): void;
  loading: boolean;
  filterCount: number;
}

export function EmptyState({ onOpen, onSample, onDropFile, loading, filterCount }: Props) {
  const [over, setOver] = useState(false);
  return (
    <div className="empty">
      <div
        className={`dropzone${over ? ' over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOver(false);
          const file = e.dataTransfer.files[0];
          if (file) onDropFile(file);
        }}
      >
        <div className="dropzone-icon">
          <ImagePlus size={30} strokeWidth={1.8} />
        </div>
        <h1>
          Edit photos with a <span className="gradient-text">C++ engine</span>
        </h1>
        <p>Drop an image here, paste one from your clipboard, or pick a file. PNG, JPEG, WebP, GIF and more.</p>
        <div className="empty-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={onOpen} disabled={loading}>
            <Upload size={17} /> Open image
          </button>
          <button type="button" className="btn btn-secondary btn-lg" onClick={onSample} disabled={loading}>
            <Sparkles size={17} /> Try the sample
          </button>
        </div>
        <span className="kbd-hint">
          <kbd>Ctrl</kbd> <kbd>O</kbd> to open · <kbd>Ctrl</kbd> <kbd>V</kbd> to paste
        </span>
      </div>
      <div className="feature-row">
        <div className="feature">
          <Cpu size={18} />
          <strong>Real C++</strong>
          <span>Every pixel is processed by the ImageTransform C++ code.</span>
        </div>
        <div className="feature">
          <Layers3 size={18} />
          <strong>Non-destructive</strong>
          <span>Stack, reorder and tweak edits. Unlimited undo.</span>
        </div>
        <div className="feature">
          <Sparkles size={18} />
          <strong>{filterCount} filters</strong>
          <span>From Illinify and Spotlight to blur, grain and vignette.</span>
        </div>
      </div>
    </div>
  );
}
