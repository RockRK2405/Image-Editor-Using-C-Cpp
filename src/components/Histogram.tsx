import { useEffect, useMemo, useRef } from 'react';

interface Bins {
  r: Uint32Array;
  g: Uint32Array;
  b: Uint32Array;
  l: Uint32Array;
  mean: number;
}

function computeBins(image: ImageData): Bins {
  const r = new Uint32Array(256);
  const g = new Uint32Array(256);
  const b = new Uint32Array(256);
  const l = new Uint32Array(256);
  const d = image.data;
  // Sampling every 2nd (or 4th) pixel is plenty for a display histogram.
  const stride = d.length > 4_000_000 ? 16 : 8;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < d.length; i += stride) {
    if (d[i + 3] === 0) continue;
    r[d[i]]++;
    g[d[i + 1]]++;
    b[d[i + 2]]++;
    const lum = Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
    l[lum]++;
    sum += lum;
    count++;
  }
  return { r, g, b, l, mean: count ? sum / count : 0 };
}

export function Histogram({ image }: { image: ImageData | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bins = useMemo(() => (image ? computeBins(image) : null), [image]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    if (!bins) return;

    // Square-root scaling keeps small populations visible next to large peaks.
    let max = 1;
    for (const channel of [bins.r, bins.g, bins.b]) {
      for (let i = 1; i < 255; i++) max = Math.max(max, Math.sqrt(channel[i]));
    }
    const path = (channel: Uint32Array) => {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i < 256; i++) {
        const v = Math.min(1, Math.sqrt(channel[i]) / max);
        ctx.lineTo((i / 255) * w, h - v * (h - 2));
      }
      ctx.lineTo(w, h);
      ctx.closePath();
    };

    ctx.globalCompositeOperation = 'lighter';
    const colors: [Uint32Array, string][] = [
      [bins.r, 'rgba(255, 70, 90, 0.55)'],
      [bins.g, 'rgba(60, 220, 130, 0.5)'],
      [bins.b, 'rgba(70, 130, 255, 0.6)'],
    ];
    for (const [channel, color] of colors) {
      path(channel);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    path(bins.l);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }, [bins]);

  return (
    <div className="histogram">
      <canvas ref={canvasRef} aria-label="Histogram" />
      <div className="histogram-meta num">
        <span>Shadows</span>
        <span>{bins ? `Mean ${Math.round((bins.mean / 255) * 100)}%` : '—'}</span>
        <span>Highlights</span>
      </div>
    </div>
  );
}
