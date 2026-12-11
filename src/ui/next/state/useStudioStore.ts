import {useCallback,useEffect,useRef,useState} from 'react';
import type {AppState,WorkbenchDraft} from '../../../shared/types';
import {DEFAULT_EVOLINK,evolinkOptions,type EvolinkOptions} from '../../../shared/evolink';
import {draftSignature} from '../../../shared/draft-comparison';
import {getTransport} from './transport';

export interface NativeBridgeStatus {
  connected?: boolean;
  codexAvailable?: boolean;
  codexMessage?: string;
  version?: string;
  [key: string]: unknown;
}

export interface SaveDraftResult {
  saved: boolean;
  conflict?: boolean;
  error?: string;
}

const imageCache = new Map<string, string>();
const inflightImages = new Map<string, Promise<string | undefined>>();

export function clearThumbnailCache(): void {
  imageCache.clear();
}

export function useAssetThumbnail(assetId: string | undefined, full = false): string | undefined {
  const key = assetId ? `${assetId}:${full ? 'full' : 'thumb'}` : '';
  const [url, setUrl] = useState<string | undefined>(() => (key ? imageCache.get(key) : undefined));

  useEffect(() => {
    if (!assetId || !key) {
      setUrl(undefined);
      return;
    }
    const cached = imageCache.get(key);
    if (cached) {
      setUrl(cached);
      return;
    }
    let alive = true;
    let pending = inflightImages.get(key);
    if (!pending) {
      pending = getTransport()
        .rpc<{url?: string; thumbnailOnly?: boolean}>('asset.get', {id: assetId, thumbnail: !full})
        .then(res => {
          // Never cache restricted/thumbnailOnly responses in the shared unrestricted cache (Checklist 5.2/5.7).
          if (res?.url && res.thumbnailOnly !== true) {
            if (imageCache.size > 400) {
              const firstKey = imageCache.keys().next().value;
              if (firstKey) imageCache.delete(firstKey);
            }
            imageCache.set(key, res.url);
          }
          return res?.url;
        })
        .catch(() => undefined)
        .finally(() => {
          inflightImages.delete(key);
        });
      inflightImages.set(key, pending);
    }
    void pending.then(resolved => {
      if (alive) setUrl(resolved);
    });
    return () => {
      alive = false;
    };
  }, [assetId, full, key]);

  return url;
}

export function useStudioStore() {
  const [state, setState] = useState<AppState | undefined>();
  const [bridgeStatus, setBridgeStatus] = useState<NativeBridgeStatus | undefined>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);
  const refreshTimer = useRef<number | undefined>(undefined);
  const refreshEpoch = useRef(0);
  const saveChain = useRef<Promise<unknown>>(Promise.resolve());
  const stateRef = useRef<AppState | undefined>(undefined);
  stateRef.current = state;

  const refresh = useCallback(async (silent = false) => {
    const epoch = ++refreshEpoch.current;
    if (!silent && !stateRef.current) setLoading(true);
    try {
      const next = await getTransport().rpc<AppState>('state');
      if (epoch !== refreshEpoch.current) return;
      stateRef.current = next;
      setState(next);
      setError('');
    } catch (reason) {
      if (epoch !== refreshEpoch.current) return;
      setError(reason instanceof Error ? reason.message : '本机资料暂不可读，请刷新重试');
    } finally {
      if (epoch === refreshEpoch.current) setLoading(false);
    }
  }, []);

  const refreshBridge = useCallback(async () => {
    try {
      const status = await getTransport().rpc<NativeBridgeStatus>('status');
      setBridgeStatus(status);
    } catch {
      setBridgeStatus({connected: false});
    }
  }, []);

  useEffect(() => {
    void refresh();
    void refreshBridge();
    const unsubscribe = getTransport().subscribe(() => {
      window.clearTimeout(refreshTimer.current);
      refreshTimer.current = window.setTimeout(() => {
        void refresh(true);
      }, 60);
    });
    return () => {
      window.clearTimeout(refreshTimer.current);
      unsubscribe();
    };
  }, [refresh, refreshBridge]);

  // Serialized draft CAS save queue to prevent concurrent rapid toggles from clobbering each other.
  const saveDraft = useCallback((updater: (current: WorkbenchDraft) => WorkbenchDraft): Promise<SaveDraftResult> => {
    const run = async (): Promise<SaveDraftResult> => {
      const current = stateRef.current;
      if (!current) return {saved: false, error: '工作台资料尚未就绪'};
      const expectedDraft = current.draft;
      const nextDraft = updater(expectedDraft);
      setSavingDraft(true);
      try {
        const result = await getTransport().rpc<{saved: boolean; draft?: WorkbenchDraft}>('draft.save', {
          ...nextDraft,
          expectedDraft,
        });
        if (result?.saved && result.draft) {
          const merged: AppState = {...current, draft: result.draft};
          stateRef.current = merged;
          setState(merged);
        } else {
          await refresh(true);
        }
        if (!result?.saved) {
          return {
            saved: false,
            conflict: true,
            error: '草稿已在其他窗口更新，已刷新为最新内容。',
          };
        }
        if (result.draft && draftSignature(result.draft) !== draftSignature(nextDraft)) {
          return {saved: true};
        }
        return {saved: true};
      } catch (reason) {
        return {
          saved: false,
          error: reason instanceof Error ? reason.message : '保存草稿失败',
        };
      } finally {
        setSavingDraft(false);
      }
    };
    const nextPromise = saveChain.current.then(run, run);
    saveChain.current = nextPromise.catch(() => {});
    return nextPromise;
  }, [refresh]);

  const patchQuickPrefs = useCallback(
    (
      updater: (quick: AppState['prefs']['quick']) => Partial<AppState['prefs']['quick']>,
    ): Promise<{saved: boolean; error?: string}> => {
      const current = stateRef.current;
      if (!current) return Promise.resolve({saved: false, error: '工作台资料尚未就绪'});
      const patch = updater(current.prefs.quick);
      const optimistic: AppState = {
        ...current,
        prefs: {
          ...current.prefs,
          quick: {...current.prefs.quick, ...patch},
        },
      };
      stateRef.current = optimistic;
      setState(optimistic);

      const run = async (): Promise<{saved: boolean; error?: string}> => {
        try {
          await getTransport().rpc('prefs.save', {prefs: {quick: patch}});
          return {saved: true};
        } catch (reason) {
          await refresh(true);
          return {
            saved: false,
            error: reason instanceof Error ? reason.message : '保存设置失败',
          };
        }
      };
      const nextPromise = saveChain.current.then(run, run);
      saveChain.current = nextPromise.catch(() => {});
      return nextPromise;
    },
    [refresh],
  );

  const patchEvolink = useCallback(
    (patch: Partial<EvolinkOptions>): Promise<{saved: boolean; error?: string}> => {
      const current = stateRef.current;
      if (!current) return Promise.resolve({saved: false, error: '工作台资料尚未就绪'});
      const nextEvolink = evolinkOptions({...DEFAULT_EVOLINK, ...current.prefs.evolink, ...patch});
      const optimistic: AppState = {
        ...current,
        prefs: {
          ...current.prefs,
          evolink: nextEvolink,
        },
      };
      stateRef.current = optimistic;
      setState(optimistic);

      const run = async (): Promise<{saved: boolean; error?: string}> => {
        try {
          await getTransport().rpc('prefs.save', {prefs: {evolink: nextEvolink}});
          return {saved: true};
        } catch (reason) {
          await refresh(true);
          return {
            saved: false,
            error: reason instanceof Error ? reason.message : '保存分辨率失败',
          };
        }
      };
      const nextPromise = saveChain.current.then(run, run);
      saveChain.current = nextPromise.catch(() => {});
      return nextPromise;
    },
    [refresh],
  );

  return {
    state,
    bridgeStatus,
    loading,
    error,
    savingDraft,
    refresh,
    refreshBridge,
    saveDraft,
    patchQuickPrefs,
    patchEvolink,
  };
}
