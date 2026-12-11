import {useEffect,useRef,type ReactNode} from 'react';
import {useImagePreview} from '../../ImagePreview';
import {AssetThumb} from './AssetThumb';

export interface InteractiveAssetTileProps {
  assetId: string;
  alt: string;
  selected: boolean;
  dimmed?: boolean;
  badge?: string;
  aspectClass?: string;
  natural?: boolean;
  className?: string;
  overlay?: ReactNode;
  onSelect: (assetId: string) => void;
  onOpenDetail: (assetId: string) => void;
}

/**
 * Unified thumbnail gesture across the workbench:
 * - 1st click: select (shows rose-pink border)
 * - 2nd click while selected: open asset/work detail
 * - Double-click: open full-resolution lightbox preview (cancels detail navigation)
 */
export function InteractiveAssetTile({
  assetId,
  alt,
  selected,
  dimmed = false,
  badge,
  aspectClass = 'aspect-[3/4]',
  natural = false,
  className = '',
  overlay,
  onSelect,
  onOpenDetail,
}: InteractiveAssetTileProps) {
  const showImage = useImagePreview();
  const detailTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      window.clearTimeout(detailTimer.current);
    };
  }, []);

  const handleClick = () => {
    window.clearTimeout(detailTimer.current);
    if (!selected) {
      onSelect(assetId);
      return;
    }
    detailTimer.current = window.setTimeout(() => {
      onOpenDetail(assetId);
    }, 220);
  };

  const handleDoubleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    window.clearTimeout(detailTimer.current);
    showImage?.({id: assetId, alt, opener: event.currentTarget});
  };

  return (
    <div
      className={`group relative rounded-lg overflow-hidden border transition bg-muted ${natural ? '' : aspectClass} ${
        selected
          ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent-muted)] shadow-xs'
          : 'border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]'
      } ${dimmed ? 'opacity-55' : ''} ${className}`}
    >
      <button
        type="button"
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        aria-pressed={selected}
        title={`${alt}（单击选中，再次点击进详情，双击放大）`}
        className="w-full h-full block cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]"
      >
        <AssetThumb
          assetId={assetId}
          alt={alt}
          className={natural ? 'w-full h-auto !object-contain block' : 'w-full h-full !object-contain'}
        />
      </button>

      {badge && (
        <span className="pointer-events-none absolute bottom-0 inset-x-0 px-1.5 py-0.5 bg-black/55 text-white text-[10px] truncate text-center">
          {badge}
        </span>
      )}

      {overlay}
    </div>
  );
}
