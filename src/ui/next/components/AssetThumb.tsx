import {useAssetThumbnail} from '../state/useStudioStore';

export function AssetThumb({
  assetId,
  alt,
  full = false,
  fit = 'cover',
  className = '',
  placeholder = '暂无图片',
}: {
  assetId?: string;
  alt: string;
  full?: boolean;
  fit?: 'cover' | 'contain';
  className?: string;
  placeholder?: string;
}) {
  const url = useAssetThumbnail(assetId, full);
  if (!assetId || !url) {
    return (
      <div
        className={`flex items-center justify-center bg-muted text-secondary text-xs select-none ${className}`}
        aria-label={alt}
      >
        {placeholder}
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={`${fit === 'contain' ? 'object-contain' : 'object-cover'} ${className}`}
    />
  );
}
