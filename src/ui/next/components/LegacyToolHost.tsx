import {useEffect,useRef} from 'react';
import {Button} from '@astryxdesign/core';
import {X} from 'lucide-react';

export interface LegacyToolRequest {
  tool: string;
  title: string;
  mode: 'page' | 'drawer';
  extra?: Record<string, string>;
}

function buildToolUrl(request: LegacyToolRequest): string {
  if (request.tool === 'color-studio') {
    const params = new URLSearchParams({tool: 'color-studio'});
    if (request.extra?.source) params.set('source', request.extra.source);
    return `index.html?${params.toString()}`;
  }
  const params = new URLSearchParams({ui: 'connected', hostTool: request.tool});
  if (request.extra) {
    for (const [k, v] of Object.entries(request.extra)) {
      if (v) params.set(k, v);
    }
  }
  return `index.html?${params.toString()}`;
}

export function LegacyToolHost({
  request,
  hidden = false,
  onClose,
}: {
  request: LegacyToolRequest;
  hidden?: boolean;
  onClose?: () => void;
}) {
  const src = buildToolUrl(request);
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!onClose) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== location.origin) return;
      if (event.source !== frameRef.current?.contentWindow) return;
      if (event.data?.type === 'yingzuo:host-tool-closed') {
        onClose();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onClose]);

  if (request.mode === 'page') {
    return (
      <div
        hidden={hidden}
        className={`flex-1 min-h-0 flex flex-col bg-surface overflow-hidden ${hidden ? 'hidden' : ''}`}
      >
        <iframe
          ref={frameRef}
          key={src}
          src={src}
          title={request.title}
          className="w-full flex-1 border-0 block bg-surface"
        />
      </div>
    );
  }

  // Color Studio is a standalone app without an inner modal backdrop, so give it a centered frame.
  if (request.tool === 'color-studio') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px]">
        <section
          aria-label={request.title}
          className="w-[min(1440px,95vw)] h-[92dvh] rounded-2xl bg-surface border border-[var(--color-border-emphasized)] shadow-2xl flex flex-col overflow-hidden"
        >
          <div className="h-10 px-4 border-b border-[var(--color-border)] flex items-center justify-between gap-2 shrink-0 bg-surface">
            <h2 className="text-xs font-semibold text-primary">{request.title}</h2>
            {onClose && (
              <Button
                variant="ghost"
                size="sm"
                isIconOnly
                label="关闭色彩工作室"
                icon={<X className="w-4 h-4" />}
                onClick={onClose}
              />
            )}
          </div>
          <iframe
            ref={frameRef}
            key={src}
            src={src}
            title={request.title}
            className="w-full flex-1 border-0 block bg-surface"
          />
        </section>
      </div>
    );
  }

  // Legacy modals already render their own centered <dialog> + backdrop + close button.
  // Hosting them in a transparent full-viewport layer keeps them dead-center with zero double chrome.
  return (
    <div className="fixed inset-0 z-50 bg-transparent">
      <iframe
        ref={frameRef}
        key={src}
        src={src}
        title={request.title}
        allowTransparency
        className="w-full h-full border-0 block bg-transparent"
      />
    </div>
  );
}
