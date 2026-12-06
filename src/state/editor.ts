/** Edit-stack state with undo/redo. */
import type { Layer } from '../engine/types';

export interface EditorState {
  past: Layer[][];
  present: Layer[];
  future: Layer[][];
  selected: string | null;
}

export type EditorAction =
  | { type: 'add'; layer: Layer }
  | { type: 'remove'; uid: string }
  | { type: 'duplicate'; uid: string; newUid: string }
  | { type: 'toggle'; uid: string }
  | { type: 'move'; uid: string; to: number }
  | { type: 'set'; uid: string; param: string; value: number; record?: boolean }
  | { type: 'reset'; uid: string; values: Record<string, number> }
  | { type: 'replace'; layers: Layer[] }
  | { type: 'select'; uid: string | null }
  /** Saves an undo point before a continuous edit (e.g. a slider drag). */
  | { type: 'checkpoint' }
  | { type: 'undo' }
  | { type: 'redo' };

const HISTORY_LIMIT = 100;

export const initialEditorState: EditorState = { past: [], present: [], future: [], selected: null };

let uidCounter = 0;
export function newUid(): string {
  uidCounter += 1;
  return `layer-${Date.now().toString(36)}-${uidCounter}`;
}

function commit(state: EditorState, present: Layer[], selected = state.selected): EditorState {
  return {
    past: [...state.past, state.present].slice(-HISTORY_LIMIT),
    present,
    future: [],
    selected,
  };
}

function mapLayer(layers: Layer[], uid: string, fn: (layer: Layer) => Layer): Layer[] {
  return layers.map((layer) => (layer.uid === uid ? fn(layer) : layer));
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'add':
      return commit(state, [...state.present, action.layer], action.layer.uid);

    case 'remove': {
      const index = state.present.findIndex((l) => l.uid === action.uid);
      if (index < 0) return state;
      const present = state.present.filter((l) => l.uid !== action.uid);
      const selected =
        state.selected === action.uid ? (present[Math.min(index, present.length - 1)]?.uid ?? null) : state.selected;
      return commit(state, present, selected);
    }

    case 'duplicate': {
      const index = state.present.findIndex((l) => l.uid === action.uid);
      if (index < 0) return state;
      const copy = { ...state.present[index], uid: action.newUid, values: { ...state.present[index].values } };
      const present = [...state.present];
      present.splice(index + 1, 0, copy);
      return commit(state, present, copy.uid);
    }

    case 'toggle':
      return commit(state, mapLayer(state.present, action.uid, (l) => ({ ...l, enabled: !l.enabled })));

    case 'move': {
      const from = state.present.findIndex((l) => l.uid === action.uid);
      const to = Math.max(0, Math.min(state.present.length - 1, action.to));
      if (from < 0 || from === to) return state;
      const present = [...state.present];
      const [layer] = present.splice(from, 1);
      present.splice(to, 0, layer);
      return commit(state, present);
    }

    case 'set': {
      const layer = state.present.find((l) => l.uid === action.uid);
      if (!layer || layer.values[action.param] === action.value) return state;
      const present = mapLayer(state.present, action.uid, (l) => ({
        ...l,
        values: { ...l.values, [action.param]: action.value },
      }));
      return action.record ? commit(state, present) : { ...state, present };
    }

    case 'reset':
      return commit(state, mapLayer(state.present, action.uid, (l) => ({ ...l, values: { ...action.values } })));

    case 'replace':
      return commit(state, action.layers, action.layers[0]?.uid ?? null);

    case 'select':
      return { ...state, selected: action.uid };

    case 'checkpoint':
      return { ...state, past: [...state.past, state.present].slice(-HISTORY_LIMIT), future: [] };

    case 'undo': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future],
        selected: previous.some((l) => l.uid === state.selected) ? state.selected : (previous[0]?.uid ?? null),
      };
    }

    case 'redo': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        past: [...state.past, state.present],
        present: next,
        future: state.future.slice(1),
        selected: next.some((l) => l.uid === state.selected) ? state.selected : (next[0]?.uid ?? null),
      };
    }
  }
}
