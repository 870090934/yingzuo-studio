import {ChevronRight,MessageSquareText} from 'lucide-react';
import {NextDirectorPanel} from './NextDirectorPanel';

export interface DirectorRailProps {
  open: boolean;
  width: number;
  contextKey: string;
  reviewRequest?: {assetId: string; assetName: string; revision: string; seq: number};
  configRevision?: number;
  onOpenConfig: () => void;
  onToggle: () => void;
  onPrepare: () => Promise<void>;
  onOpenAsset: (assetId: string) => void;
  onOpenRelations?: (assetId: string) => void;
}

export function DirectorRail({
  open,
  width,
  contextKey,
  reviewRequest,
  configRevision,
  onOpenConfig,
  onToggle,
  onPrepare,
  onOpenAsset,
  onOpenRelations,
}: DirectorRailProps) {
  if (!open) {
    return (
      <aside
        aria-label="导演助手（已收起）"
        className="w-10 shrink-0 h-full bg-surface border-r border-[var(--color-border)] flex flex-col items-center py-3 gap-2 select-none"
      >
        <button
          type="button"
          onClick={onToggle}
          title="展开左侧导演栏"
          className="w-7 h-7 rounded-lg bg-accent-muted text-accent hover:opacity-90 inline-flex items-center justify-center transition cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onToggle}
          title="展开导演对话"
          className="flex flex-col items-center gap-1.5 py-2 px-1 rounded-lg text-secondary hover:text-accent hover:bg-muted transition cursor-pointer"
        >
          <MessageSquareText className="w-4 h-4" />
          <span className="text-xs font-medium [writing-mode:vertical-rl] tracking-widest">导演助手</span>
        </button>
      </aside>
    );
  }

  return (
    <aside
      aria-label="导演助手"
      style={{width}}
      className="shrink-0 h-full bg-surface border-r border-[var(--color-border)] flex flex-col min-w-0 overflow-hidden"
    >
      <NextDirectorPanel
        contextKey={contextKey}
        reviewRequest={reviewRequest}
        configRevision={configRevision}
        onOpenConfig={onOpenConfig}
        onPrepare={onPrepare}
        onOpenAsset={onOpenAsset}
        onOpenRelations={onOpenRelations}
        onCollapse={onToggle}
      />
    </aside>
  );
}
