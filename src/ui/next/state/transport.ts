import {extensionVersion,rpc as extensionRpc} from '../../api';

export interface StudioChangeEvent {
  scope?: string;
}

export interface StudioTransport {
  readonly kind: 'extension' | 'http';
  rpc<T = unknown>(op: string, args?: Record<string, unknown>): Promise<T>;
  subscribe(listener: (event: StudioChangeEvent) => void): () => void;
  getVersion(): string;
  isExtensionHost(): boolean;
}

export const extensionTransport: StudioTransport = {
  kind: 'extension',
  rpc<T = unknown>(op: string, args: Record<string, unknown> = {}): Promise<T> {
    return extensionRpc<T>(op, args);
  },
  subscribe(listener: (event: StudioChangeEvent) => void): () => void {
    const runtime = globalThis.chrome?.runtime;
    if (!runtime?.onMessage) return () => {};
    const handler = (message: unknown) => {
      if (!message || typeof message !== 'object') return;
      const record = message as {portraitStudio?: number; event?: string; scope?: string};
      if (record.portraitStudio === 1 && record.event === 'changed') {
        listener({scope: record.scope});
      }
    };
    runtime.onMessage.addListener(handler);
    return () => {
      try {
        runtime.onMessage.removeListener(handler);
      } catch {
        // Ignore invalidated extension context during reload.
      }
    };
  },
  getVersion(): string {
    return extensionVersion();
  },
  isExtensionHost(): boolean {
    return typeof globalThis.chrome?.runtime?.id === 'string' && globalThis.chrome.runtime.id.length > 0;
  },
};

let activeTransport: StudioTransport = extensionTransport;

export function getTransport(): StudioTransport {
  return activeTransport;
}

export function setTransport(transport: StudioTransport): void {
  activeTransport = transport;
}
