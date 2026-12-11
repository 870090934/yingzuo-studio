import {useMemo,useState} from 'react';
import {Button} from '@astryxdesign/core';
import {Check,Search,X} from 'lucide-react';
import type {AppState} from '../../../shared/types';
import {isClassifiedAsset} from '../../../shared/category-reverse-actions';
import {AssetThumb} from './AssetThumb';

export interface NextAssetPickerDialogProps {
  title: string;
  state: AppState;
  activeId?: string;
  excludeClassified?: boolean;
  onSelect: (assetId: string) => void;
  onClose: () => void;
}

export function NextAssetPickerDialog({
  title,
  state,
  activeId,
  excludeClassified = false,
  onSelect,
  onClose,
}: NextAssetPickerDialogProps) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(48);

  const allAssets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...state.assets]
      .filter(a => !a.deletedAt && (!excludeClassified || !isClassifiedAsset(a)))
      .filter(a => {
        if (!q) return true;
        return (
          a.name.toLowerCase().includes(q) ||
          (a.collection ?? '').toLowerCase().includes(q) ||
          (a.tags ?? []).some(k => k.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [state.assets, query]);

  const visible = allAssets.slice(0, limit);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-[min(1200px,94vw)] h-[86dvh] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-5 py-3 border-b border-[var(--color-border)] bg-card flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-sm font-semibold text-primary">{title}</h2>
            <p className="text-[11px] text-secondary">共 {allAssets.length} 张可选素材，点击即选</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative w-64">
              <Search className="w-3.5 h-3.5 text-secondary absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={query}
                onChange={e => {
                  setQuery(e.target.value);
                  setLimit(48);
                }}
                placeholder="搜索名称、集合或关键词…"
                className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-muted border border-[var(--color-border)] focus:border-[var(--color-accent)] outline-none text-xs text-primary"
              />
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={`关闭${title}`}
              className="w-8 h-8 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-4 bg-body">
          {visible.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-xs text-secondary">
              未找到匹配的素材
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3">
                {visible.map(asset => {
                  const selected = asset.id === activeId;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => onSelect(asset.id)}
                      className={`group rounded-xl overflow-hidden bg-card border text-left transition cursor-pointer flex flex-col ${
                        selected
                          ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/25'
                          : 'border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]'
                      }`}
                    >
                      <div className="relative aspect-[3/4] bg-muted overflow-hidden">
                        <AssetThumb assetId={asset.id} alt={asset.name} fit="contain" className="w-full h-full" />
                        {selected && (
                          <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-accent-bg text-on-accent inline-flex items-center justify-center shadow">
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                      <div className="px-2 py-1.5 border-t border-[var(--color-border)]">
                        <div className="text-[11px] font-medium text-primary truncate">{asset.name}</div>
                        <div className="text-[10px] text-secondary truncate">
                          {asset.width} × {asset.height}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
              {limit < allAssets.length && (
                <div className="pt-4 flex justify-center">
                  <Button
                    variant="secondary"
                    size="sm"
                    label={`加载更多（已显示 ${visible.length} / ${allAssets.length}）`}
                    onClick={() => setLimit(prev => prev + 48)}
                  />
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
