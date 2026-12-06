/**
 * Controls generated from the manifest's parameter definitions. A filter
 * added in C++ gets working controls here without any frontend change.
 */
import { useEffect, useRef, useState } from 'react';

import type { ParamDef } from '../engine/types';

export interface ParamEvents {
  /** `record` = create an undo step for this change. */
  onChange(paramId: string, value: number, record: boolean): void;
  /** Called once before a continuous change (drag) so it is undone in one step. */
  onCheckpoint(): void;
}

function decimals(step: number): number {
  const text = String(step);
  return text.includes('.') ? text.split('.')[1].length : 0;
}

function clamp(value: number, p: ParamDef): number {
  const stepped = Math.round((value - p.min) / p.step) * p.step + p.min;
  return Math.min(p.max, Math.max(p.min, Number(stepped.toFixed(decimals(p.step)))));
}

function NumberField({ param, value, onCommit }: { param: ParamDef; value: number; onCommit(v: number): void }) {
  const [text, setText] = useState(value.toFixed(decimals(param.step)));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(value.toFixed(decimals(param.step)));
  }, [value, param.step]);

  const commit = () => {
    const parsed = Number(text);
    if (Number.isFinite(parsed)) onCommit(clamp(parsed, param));
    else setText(value.toFixed(decimals(param.step)));
  };

  return (
    <label className="control-value num">
      <input
        value={text}
        inputMode="decimal"
        aria-label={param.label}
        onFocus={(e) => {
          focused.current = true;
          e.target.select();
        }}
        onBlur={() => {
          focused.current = false;
          commit();
        }}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setText(value.toFixed(decimals(param.step)));
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {param.unit && <span className="unit">{param.unit}</span>}
    </label>
  );
}

const KEY_STEPS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

function SliderControl({ param, value, events }: { param: ParamDef; value: number; events: ParamEvents }) {
  const span = param.max - param.min || 1;
  const fill = ((value - param.min) / span) * 100;
  const zero = param.min < 0 && param.max > 0 ? ((0 - param.min) / span) * 100 : 0;
  return (
    <div>
      <div className="control-row">
        <span
          className="control-label"
          title="Double-click to reset"
          onDoubleClick={() => events.onChange(param.id, param.default, true)}
        >
          {param.label}
        </span>
        <NumberField param={param} value={value} onCommit={(v) => events.onChange(param.id, v, true)} />
      </div>
      <input
        type="range"
        className={`range${param.widget === 'hue' ? ' hue' : ''}`}
        min={param.min}
        max={param.max}
        step={param.step}
        value={value}
        aria-label={param.label}
        style={{ '--fill': `${fill}%`, '--zero': `${zero}%` } as React.CSSProperties}
        onPointerDown={() => events.onCheckpoint()}
        onKeyDown={(e) => {
          if (KEY_STEPS.has(e.key)) events.onCheckpoint();
        }}
        onDoubleClick={() => events.onChange(param.id, param.default, true)}
        onChange={(e) => events.onChange(param.id, Number(e.target.value), false)}
      />
    </div>
  );
}

function ToggleControl({ param, value, events }: { param: ParamDef; value: number; events: ParamEvents }) {
  const on = value >= 0.5;
  return (
    <button
      type="button"
      className="toggle"
      role="switch"
      aria-checked={on}
      onClick={() => events.onChange(param.id, on ? 0 : 1, true)}
    >
      <span className="control-label">{param.label}</span>
      <span className={`switch${on ? ' on' : ''}`} />
    </button>
  );
}

function SelectControl({ param, value, events }: { param: ParamDef; value: number; events: ParamEvents }) {
  const options = param.options ?? [];
  if (options.length <= 3) {
    return (
      <div>
        <div className="control-row">
          <span className="control-label">{param.label}</span>
        </div>
        <div className="segmented" role="radiogroup" aria-label={param.label}>
          {options.map((option, index) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={Math.round(value) === index}
              className={Math.round(value) === index ? 'active' : ''}
              onClick={() => events.onChange(param.id, index, true)}
            >
              {option}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div>
      <div className="control-row">
        <span className="control-label">{param.label}</span>
      </div>
      <select
        className="text-input"
        value={Math.round(value)}
        onChange={(e) => events.onChange(param.id, Number(e.target.value), true)}
      >
        {options.map((option, index) => (
          <option key={option} value={index}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );
}

function PointControl({
  px,
  py,
  x,
  y,
  events,
}: {
  px: ParamDef;
  py: ParamDef;
  x: number;
  y: number;
  events: ParamEvents;
}) {
  const padRef = useRef<HTMLDivElement>(null);

  const update = (event: React.PointerEvent) => {
    const rect = padRef.current!.getBoundingClientRect();
    const nx = clamp(((event.clientX - rect.left) / rect.width) * 100, px);
    const ny = clamp(((event.clientY - rect.top) / rect.height) * 100, py);
    events.onChange(px.id, nx, false);
    events.onChange(py.id, ny, false);
  };

  return (
    <div className="point-control">
      <div
        ref={padRef}
        className="point-pad"
        role="slider"
        aria-label="Position"
        aria-valuetext={`${x.toFixed(0)}%, ${y.toFixed(0)}%`}
        onPointerDown={(e) => {
          events.onCheckpoint();
          e.currentTarget.setPointerCapture(e.pointerId);
          update(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) update(e);
        }}
      >
        <span className="dot" style={{ left: `${x}%`, top: `${y}%` }} />
      </div>
      <div className="point-values">
        <div className="control-row">
          <span className="control-label">{px.label}</span>
          <NumberField param={px} value={x} onCommit={(v) => events.onChange(px.id, v, true)} />
        </div>
        <div className="control-row">
          <span className="control-label">{py.label}</span>
          <NumberField param={py} value={y} onCommit={(v) => events.onChange(py.id, v, true)} />
        </div>
        <span className="hint">Drag here or the handle on the image.</span>
      </div>
    </div>
  );
}

/** Renders every parameter of a filter; point-x/point-y pairs become one 2D pad. */
export function ParamList({
  params,
  values,
  events,
}: {
  params: ParamDef[];
  values: Record<string, number>;
  events: ParamEvents;
}) {
  const items: React.ReactNode[] = [];
  for (let i = 0; i < params.length; i++) {
    const p = params[i];
    const value = values[p.id] ?? p.default;
    const next = params[i + 1];
    if (p.widget === 'point-x' && next?.widget === 'point-y') {
      items.push(
        <PointControl key={p.id} px={p} py={next} x={value} y={values[next.id] ?? next.default} events={events} />,
      );
      i++;
    } else if (p.widget === 'toggle') {
      items.push(<ToggleControl key={p.id} param={p} value={value} events={events} />);
    } else if (p.widget === 'select') {
      items.push(<SelectControl key={p.id} param={p} value={value} events={events} />);
    } else {
      items.push(<SliderControl key={p.id} param={p} value={value} events={events} />);
    }
  }
  return <>{items}</>;
}

/** First pair of point parameters of a filter, used for the on-canvas handle. */
export function pointParams(params: ParamDef[]): [ParamDef, ParamDef] | null {
  const i = params.findIndex((p, index) => p.widget === 'point-x' && params[index + 1]?.widget === 'point-y');
  return i >= 0 ? [params[i], params[i + 1]] : null;
}
