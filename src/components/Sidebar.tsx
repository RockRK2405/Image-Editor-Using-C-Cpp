/** Left-hand panel: the filter library (from the C++ manifest) and presets. */
import { Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import type { Manifest } from '../engine/types';
import type { Preset } from '../lib/presets';
import { FilterIcon } from './icons';
import { ImageDataCanvas } from './ImageDataCanvas';

export type LibraryTab = 'filters' | 'presets';

interface Props {
  manifest: Manifest;
  tab: LibraryTab;
  onTab(tab: LibraryTab): void;
  hasImage: boolean;
  onAddFilter(id: string): void;
  presets: Preset[];
  presetThumbs: Record<string, ImageData>;
  originalThumb: ImageData | null;
  activePreset: string | null;
  onApplyPreset(preset: Preset | null): void;
  className?: string;
}

export function Sidebar({
  manifest,
  tab,
  onTab,
  hasImage,
  onAddFilter,
  presets,
  presetThumbs,
  originalThumb,
  activePreset,
  onApplyPreset,
  className = '',
}: Props) {
  const [query, setQuery] = useState('');

  const categories = useMemo(() => {
    const q = query.trim().toLowerCase();
    const groups = new Map<string, Manifest['filters']>();
    for (const f of manifest.filters) {
      const match =
        !q || f.name.toLowerCase().includes(q) || f.description.toLowerCase().includes(q) || f.category.toLowerCase().includes(q);
      if (!match) continue;
      if (!groups.has(f.category)) groups.set(f.category, []);
      groups.get(f.category)!.push(f);
    }
    return [...groups.entries()];
  }, [manifest, query]);

  return (
    <aside className={`sidebar ${className}`}>
      <div className="panel-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'filters'}
          className={`panel-tab${tab === 'filters' ? ' active' : ''}`}
          onClick={() => onTab('filters')}
        >
          Filters
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'presets'}
          className={`panel-tab${tab === 'presets' ? ' active' : ''}`}
          onClick={() => onTab('presets')}
        >
          Presets
        </button>
      </div>

      {tab === 'filters' ? (
        <div className="panel-scroll">
          <div className="search">
            <Search size={15} />
            <input
              type="search"
              placeholder={`Search ${manifest.filters.length} filters…`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search filters"
            />
          </div>
          {categories.map(([category, filters]) => (
            <section key={category} className="category">
              <div className="category-title">
                <span>{category}</span>
                <span className="num">{filters.length}</span>
              </div>
              <div className="filter-grid">
                {filters.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className="filter-tile"
                    title={`${f.description}${f.classic ? ' · original ImageTransform.cpp function' : ''}`}
                    disabled={!hasImage}
                    onClick={() => onAddFilter(f.id)}
                  >
                    <span className="tile-icon">
                      <FilterIcon id={f.id} />
                    </span>
                    <span className="tile-name">{f.name}</span>
                    {f.classic && <span className="classic-dot" />}
                    <Plus size={14} className="tile-plus" />
                  </button>
                ))}
              </div>
            </section>
          ))}
          {categories.length === 0 && <p className="hint">No filter matches “{query}”.</p>}
          <p className="library-note">
            <span className="classic-dot" /> Original <code>ImageTransform.cpp</code> functions
          </p>
        </div>
      ) : (
        <div className="panel-scroll">
          <div className="preset-grid">
            <button
              type="button"
              className={`preset${activePreset === 'original' ? ' active' : ''}`}
              disabled={!hasImage}
              onClick={() => onApplyPreset(null)}
            >
              <div className={`preset-thumb${originalThumb ? '' : ' shimmer'}`}>
                {originalThumb && <ImageDataCanvas image={originalThumb} />}
              </div>
              <span className="preset-name">Original</span>
            </button>
            {presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`preset${activePreset === preset.id ? ' active' : ''}`}
                disabled={!hasImage}
                onClick={() => onApplyPreset(preset)}
              >
                <div className={`preset-thumb${presetThumbs[preset.id] ? '' : ' shimmer'}`}>
                  {presetThumbs[preset.id] && <ImageDataCanvas image={presetThumbs[preset.id]} />}
                </div>
                <span className="preset-name">{preset.name}</span>
              </button>
            ))}
          </div>
          <p className="hint" style={{ marginTop: 14 }}>
            Presets replace your edit stack with a combination of filters. You can fine-tune every step afterwards.
          </p>
        </div>
      )}
    </aside>
  );
}
