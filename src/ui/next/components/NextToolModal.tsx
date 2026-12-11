import {type ReactNode} from 'react';
import {X} from 'lucide-react';

export interface NextToolModalProps {
  title: string;
  subtitle?: string;
  wide?: boolean;
  flush?: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function NextToolModal({title, subtitle, wide = true, flush = false, onClose, children}: NextToolModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/45 backdrop-blur-[2px]"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`${
          wide ? 'w-[min(1520px,96vw)] h-[92dvh]' : 'w-[min(960px,92vw)] h-[84dvh]'
        } rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden`}
      >
        <header className="px-5 py-3 border-b border-[var(--color-border)] bg-card flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-primary truncate">{title}</h2>
            {subtitle && <p className="text-[11px] text-secondary truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`关闭${title}`}
            className="w-8 h-8 rounded-lg text-secondary hover:text-primary hover:bg-muted inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>
        <div
          className={
            flush
              ? 'flex-1 min-h-0 flex flex-col overflow-hidden bg-body yz-native-tool-surface'
              : 'flex-1 min-h-0 overflow-y-auto yz-scroll p-5 bg-body yz-native-tool-surface'
          }
        >
          {children}
        </div>
      </section>
    </div>
  );
}
