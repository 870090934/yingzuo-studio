import {useMemo,useState} from 'react';
import {Badge,Button} from '@astryxdesign/core';
import {Pin,PinOff,Search,SlidersHorizontal,X} from 'lucide-react';
import type {AppState} from '../../../shared/types';
import {listProfessionalDirectory} from '../../../shared/professional-directory';

export interface ProfessionalDrawerProps {
  state: AppState;
  open: boolean;
  pinned: boolean;
  onClose: () => void;
  onTogglePin: () => void;
  onOpenOwner: (ownerId: string) => void;
  onRemoveOwner: (ownerId: string) => Promise<void>;
}

export function ProfessionalDrawer({
  state,
  open,
  pinned,
  onClose,
  onTogglePin,
  onOpenOwner,
  onRemoveOwner,
}: ProfessionalDrawerProps) {
  const [query, setQuery] = useState('');

  const directory = useMemo(() => listProfessionalDirectory(), []);
  const adoptedIds = useMemo(
    () => new Set((state.draft.inputs?.parameters ?? []).map(block => block.id)),
    [state.draft.inputs?.parameters],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? directory.filter(
          item =>
            item.name.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q) ||
            item.id.toLowerCase().includes(q),
        )
      : directory;
    return [...list].sort((a, b) => Number(adoptedIds.has(b.id)) - Number(adoptedIds.has(a.id)));
  }, [directory, query, adoptedIds]);

  if (!open && !pinned) return null;

  const panelBody = (
    <div className="h-full flex flex-col bg-surface border-l border-[var(--color-border)] overflow-hidden">
      <div className="h-11 px-3.5 border-b border-[var(--color-border)] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal className="w-4 h-4 text-accent shrink-0" />
          <h2 className="text-xs font-semibold text-primary truncate">
            专业配置 ({adoptedIds.size}/{directory.length})
          </h2>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            label={pinned ? '取消固定为独立栏' : '固定为独立栏'}
            icon={pinned ? <PinOff className="w-3.5 h-3.5 text-accent" /> : <Pin className="w-3.5 h-3.5" />}
            onClick={onTogglePin}
          />
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            label="关闭专业配置"
            icon={<X className="w-4 h-4" />}
            onClick={onClose}
          />
        </div>
      </div>

      <div className="p-2.5 border-b border-[var(--color-border)] shrink-0">
        <div className="flex items-center gap-2 h-8 px-2.5 rounded-lg bg-muted border border-[var(--color-border)]">
          <Search className="w-3.5 h-3.5 text-secondary shrink-0" />
          <input
            type="text"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="搜索光影、色彩、构图、妆造…"
            className="bg-transparent border-0 outline-none flex-1 text-xs text-primary placeholder:text-disabled min-w-0"
          />
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-2.5 space-y-1.5">
        {filtered.map(item => {
          const adopted = adoptedIds.has(item.id);
          return (
            <div
              key={item.id}
              className={`p-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${
                adopted
                  ? 'bg-accent-muted/60 border-[var(--color-border-emphasized)]'
                  : 'bg-card border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]'
              }`}
            >
              <button
                type="button"
                onClick={() => onOpenOwner(item.id)}
                className="flex-1 min-w-0 text-left cursor-pointer"
              >
                <div className="text-xs font-semibold text-primary truncate">{item.name}</div>
                <div className="text-[11px] text-secondary mt-0.5">{item.category}</div>
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                {adopted ? (
                  <>
                    <Badge variant="info" label="已采用" />
                    <button
                      type="button"
                      onClick={() => void onRemoveOwner(item.id)}
                      className="text-[11px] text-secondary hover:text-accent px-1.5 py-0.5 rounded hover:bg-muted cursor-pointer"
                    >
                      停用
                    </button>
                  </>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    label="配置"
                    onClick={() => onOpenOwner(item.id)}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  if (pinned) {
    return (
      <aside aria-label="专业配置（已固定）" className="w-[310px] shrink-0 h-full">
        {panelBody}
      </aside>
    );
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="flex-1 bg-black/20 backdrop-blur-[1px]" onClick={onClose} />
      <aside aria-label="专业配置面板" className="w-[360px] max-w-[92vw] h-full shadow-2xl">
        {panelBody}
      </aside>
    </div>
  );
}
