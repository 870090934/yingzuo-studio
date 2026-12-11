import {useEffect,useMemo,useRef,useState} from 'react';
import {Badge} from '@astryxdesign/core';
import {BookOpen,Image as ImageIcon,ListChecks,Search,Users,X} from 'lucide-react';
import type {AppState} from '../../../shared/types';
import {AssetThumb} from './AssetThumb';

export interface NextSearchModalProps {
  state: AppState;
  onClose: () => void;
  onOpenAsset: (assetId: string) => void;
  onOpenCharacter: (cardId: string) => void;
  onOpenRecipe: (kind: 'generation' | 'reverse' | 'body' | 'continue') => void;
  onOpenJob: (jobId: string) => void;
}

export function NextSearchModal({
  state,
  onClose,
  onOpenAsset,
  onOpenCharacter,
  onOpenRecipe,
  onOpenJob,
}: NextSearchModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const term = query.trim().toLowerCase();

  const matchedAssets = useMemo(
    () =>
      state.assets
        .filter(a => !a.deletedAt)
        .filter(
          a =>
            !term ||
            `${a.name} ${a.collection} ${a.classifiedReferenceCollection ?? ''} ${a.tags.join(' ')}`
              .toLowerCase()
              .includes(term),
        )
        .slice(0, 12),
    [state.assets, term],
  );

  const matchedCards = useMemo(
    () =>
      state.cards
        .filter(c => !c.deletedAt)
        .filter(c => !term || `${c.name} ${c.description ?? ''}`.toLowerCase().includes(term))
        .slice(0, 6),
    [state.cards, term],
  );

  const matchedTemplates = useMemo(
    () =>
      state.templates
        .filter(t => !t.deletedAt)
        .filter(t => !term || `${t.name} ${t.instruction ?? ''}`.toLowerCase().includes(term))
        .slice(0, 8),
    [state.templates, term],
  );

  const matchedJobs = useMemo(
    () =>
      state.jobs
        .filter(j => !term || `${j.stage} ${j.id} ${j.snapshot.prompt ?? ''}`.toLowerCase().includes(term))
        .slice(0, 6),
    [state.jobs, term],
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10dvh] p-4 bg-black/45 backdrop-blur-[2px]"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="全局搜索"
        className="w-[min(860px,92vw)] max-h-[76dvh] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--color-border)] bg-card flex items-center gap-2.5 shrink-0">
          <Search className="w-4 h-4 text-accent shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="搜索资产图片、人物卡、生图/反推方案或历史任务…"
            className="flex-1 bg-transparent border-0 outline-none text-sm text-primary placeholder:text-disabled"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭搜索"
            className="w-7 h-7 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto yz-scroll p-4 space-y-4 bg-body">
          {matchedCards.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-secondary flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-accent" />
                人物卡 ({matchedCards.length})
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                {matchedCards.map(card => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenCharacter(card.id);
                    }}
                    className="p-2 rounded-xl bg-card border border-[var(--color-border)] hover:border-[var(--color-accent)] flex items-center gap-2 text-left transition cursor-pointer"
                  >
                    <AssetThumb assetId={card.mainSourceId} alt={card.name} className="w-9 h-9 rounded-lg shrink-0" />
                    <span className="text-xs font-medium text-primary truncate">{card.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchedTemplates.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-secondary flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-accent" />
                方案与配方 ({matchedTemplates.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {matchedTemplates.map(tpl => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenRecipe(tpl.kind);
                    }}
                    className="p-2.5 rounded-xl bg-card border border-[var(--color-border)] hover:border-[var(--color-accent)] flex items-center justify-between gap-2 text-left transition cursor-pointer"
                  >
                    <span className="text-xs font-medium text-primary truncate">{tpl.name}</span>
                    <Badge variant="neutral" label={`${tpl.kind} · v${tpl.version}`} />
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchedAssets.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-secondary flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-accent" />
                资产与作品 ({matchedAssets.length})
              </div>
              <div className="grid grid-cols-4 md:grid-cols-6 gap-2">
                {matchedAssets.map(asset => (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAsset(asset.id);
                    }}
                    className="rounded-xl overflow-hidden bg-card border border-[var(--color-border)] hover:border-[var(--color-accent)] text-left transition cursor-pointer"
                  >
                    <div className="aspect-[3/4] bg-muted">
                      <AssetThumb assetId={asset.id} alt={asset.name} fit="contain" className="w-full h-full" />
                    </div>
                    <div className="px-1.5 py-1 text-[10px] text-primary truncate">{asset.name}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchedJobs.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-secondary flex items-center gap-1.5">
                <ListChecks className="w-3.5 h-3.5 text-accent" />
                任务记录 ({matchedJobs.length})
              </div>
              <div className="space-y-1.5">
                {matchedJobs.map(job => (
                  <button
                    key={job.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenJob(job.id);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-card border border-[var(--color-border)] hover:border-[var(--color-accent)] flex items-center justify-between gap-2 text-left transition cursor-pointer"
                  >
                    <span className="text-xs text-primary truncate">{job.stage || job.kind}</span>
                    <Badge variant="neutral" label={job.status} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
