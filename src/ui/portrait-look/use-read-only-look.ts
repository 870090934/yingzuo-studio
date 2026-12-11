import {useCallback, useEffect, useMemo, useState} from 'react';
import type {InspectChoice, Inspection, Mode, Reason} from '../../shared/portrait-look';
import {isExpired, matchesInspection, portraitLookReads, subscribeToPortraitLookChanges, validateDirectory, type LookDirectory, type LookReadService} from './read-only';
import {isReferenceLook} from './catalog-display';

const noPicks: readonly string[] = [];
const messageOf = (error: unknown) => error instanceof Error ? error.message : '暂时无法读取人像风格。';

type InspectionRead = {
  request: InspectChoice;
  directory: LookDirectory;
  response?: Inspection;
  error?: string;
  expired?: string;
};

export function useReadOnlyLook(
  service: LookReadService = portraitLookReads,
  subscribe = subscribeToPortraitLookChanges,
) {
  const [generation, setGeneration] = useState(0);
  const [directoryRead, setDirectoryRead] = useState<{generation:number; data?:LookDirectory; error?:string}>();
  const [read, setRead] = useState<InspectionRead>();
  const [lookId, setLookId] = useState('');
  const [mode, setMode] = useState<Mode>('full');
  const [choices, setChoices] = useState<Record<string, readonly string[]>>({});
  const refresh = useCallback(() => setGeneration(value => value + 1), []);

  useEffect(() => subscribe(refresh), [refresh, subscribe]);
  useEffect(() => {
    let active = true;
    async function open() {
      try {
        const data = validateDirectory(await service.open());
        if (active) setDirectoryRead({generation, data});
      } catch (error) {
        if (active) setDirectoryRead({generation, error: messageOf(error)});
      }
    }
    void open();
    return () => { active = false; };
  }, [service, generation]);

  const directory = directoryRead?.generation === generation ? directoryRead.data : undefined;
  const catalog = directoryRead?.data?.looks;
  const look = catalog?.find(item => item.id === lookId) ?? catalog?.[0];
  const scope = look && directory ? JSON.stringify([directory.creationKey, look.id, look.revision]) : '';
  const chosen = choices[scope] ?? noPicks;
  const request = useMemo<InspectChoice | undefined>(() => directory && look && !isReferenceLook(look) ? {
    creationKey: directory.creationKey,
    look: {id: look.id, revision: look.revision},
    mode,
    picked: chosen,
  } : undefined, [directory, look, mode, chosen]);

  useEffect(() => {
    if (!directory || !request) return;
    let active = true;
    async function inspect(current: LookDirectory, choice: InspectChoice) {
      try {
        const response = await service.inspect(choice,current.schema);
        if (!active) return;
        const reason: Reason | undefined = response.stopReason;
        if (isExpired(reason) || !matchesInspection(response, choice, current)) {
          setRead({request:choice, directory:current, expired:reason?.message || '创作条件或风格版本已更新。'});
          return;
        }
        setRead({request:choice, directory:current, response});
      } catch (error) {
        if (active) setRead({request:choice, directory:current, error:messageOf(error)});
      }
    }
    void inspect(directory, request);
    return () => { active = false; };
  }, [directory, request, service]);

  const latest = read?.request === request && read?.directory === directory ? read : undefined;
  // During a selection or mode change the same directory's rows can stay interactive.
  // The older response's body and grouping result are no longer eligible for display or copy.
  const rows = read?.directory === directory && read?.request.look.id === look?.id ?
    read?.response?.differences : undefined;

  function pick(id: string, checked: boolean) {
    if (!scope || !rows?.some(row => row.id === id && row.source === 'selection')) return;
    setChoices(previous => {
      const current = previous[scope] ?? noPicks;
      const next = checked ? [...new Set([...current, id])] : current.filter(value => value !== id);
      return {...previous, [scope]: next};
    });
  }

  return {
    directory, lastDirectory:directoryRead?.data, catalog, look, mode, setMode, setLookId, chosen, pick, refresh,
    rows, response: latest?.response, expired: latest?.expired,
    effective:directory&&read?.response&&matchesInspection(read.response,read.request,directory)?read.response.effective:undefined,
    loading: directoryRead?.generation !== generation || !!request && !latest,
    error: directoryRead?.generation === generation ? directoryRead.error ?? latest?.error : undefined,
    clear: (expected?:readonly string[])=>setChoices(previous=>!expected||previous[scope]===expected?{...previous,[scope]:noPicks}:previous),
  };
}
