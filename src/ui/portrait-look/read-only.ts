import {portraitLookSchema, type Difference, type InspectChoice, type Inspection, type PortraitLookAPI, type Reason, type Ref} from '../../shared/portrait-look';
import {rpc} from '../api';
import type {WriteDirectory} from '../../shared/portrait-look-b';

export type ReadOnlyPortraitLook = Pick<PortraitLookAPI, 'open' | 'inspect'>;
export type Directory = Awaited<ReturnType<ReadOnlyPortraitLook['open']>>;
export type LookDirectory = Directory | WriteDirectory;
export interface LookReadService {
  open():Promise<LookDirectory>;
  inspect(choice:InspectChoice, schema:LookDirectory['schema']):Promise<Inspection>;
}

export const portraitLookReads: ReadOnlyPortraitLook = {
  open: () => rpc<Directory>('portraitLook.open', {schema: portraitLookSchema}),
  inspect: choice => rpc<Inspection>('portraitLook.inspect', {schema: portraitLookSchema, choice}),
};

export function subscribeToPortraitLookChanges(invalidate: () => void, additional?:{event:string;invalidate:()=>void}) {
  const runtime = globalThis.chrome?.runtime;
  const listener = (message: {portraitStudio?: number; event?: string}, sender: chrome.runtime.MessageSender) => {
    if (!runtime || sender.id !== runtime.id || message?.portraitStudio !== 1) return;
    if (message.event === 'changed') invalidate();
    else if (additional && message.event === additional.event) additional.invalidate();
  };
  window.addEventListener('focus', invalidate);
  try { runtime?.onMessage?.addListener(listener); }
  catch { /* The next read can report an invalidated extension context. */ }
  return () => {
    window.removeEventListener('focus', invalidate);
    try { runtime?.onMessage?.removeListener(listener); }
    catch { /* The extension context can be disposed before this panel. */ }
  };
}

export function validateDirectory(directory: LookDirectory) {
  if (!directory.operations.includes('open') || !directory.operations.includes('inspect')) {
    throw new Error('当前服务未提供人像风格预览。');
  }
  if (directory.schema === 2 &&
      (directory.readOnly || !directory.features?.persistentReceipts || !directory.features.undo ||
       typeof directory.features.lookGeneration !== 'boolean' || !directory.operations.includes('dispatch') ||
       !directory.operations.includes('check'))) {
    throw new Error('人像风格采用能力尚未就绪。');
  }
  if (directory.schema !== 2 && (directory.schema !== portraitLookSchema || !directory.readOnly)) {
    throw new Error('当前人像风格接口版本不可用。');
  }
  if (directory.creationKey !== directory.context.creationKey) {
    throw new Error('目录与创作条件已失效，请刷新预览。');
  }
  return directory;
}

export function isExpired(reason?: Reason) {
  return reason?.code === 'STALE_CONTEXT' || reason?.code === 'STALE_OWNER' || reason?.code === 'STALE_PLAN';
}

export const sameRef = (left: Ref, right: Ref) => left.id === right.id && left.revision === right.revision;

export function matchesInspection(result: Inspection, request: InspectChoice, directory: LookDirectory) {
  return result.context.creationKey === request.creationKey &&
    result.context.workspaceId === directory.context.workspaceId &&
    sameRef(result.context.shot, directory.context.shot) &&
    result.context.basis === directory.context.basis &&
    result.context.draftRevision === directory.context.draftRevision &&
    sameRef(result.look, request.look) && result.mode === request.mode;
}

export function groupDifferences(rows: readonly Difference[]) {
  const groups = new Map<string, {primary: Difference[]; derived: Difference[]}>();
  for (const row of rows) {
    let group = groups.get(row.group);
    if (!group) {
      group = {primary: [], derived: []};
      groups.set(row.group, group);
    }
    group[row.source === 'selection' ? 'primary' : 'derived'].push(row);
  }
  return groups;
}

export function groupDifferencesByOwner(rows:readonly Difference[]){
  const owners=new Map<Difference['owner'],Map<string,{primary:Difference[];derived:Difference[]}>>();
  for(const [id,group] of groupDifferences(rows)){
    const owner=(group.primary[0]??group.derived[0]).owner;
    let groups=owners.get(owner);
    if(!groups){groups=new Map();owners.set(owner,groups);}
    groups.set(id,group);
  }
  return owners;
}
