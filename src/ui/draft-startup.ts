import type {DraftTarget} from '../shared/draft-target';

export type DraftStartupPreference = 'restore' | 'blank' | 'choose';
const startupKey = 'yingzuo.draft.startup-mode';
const lastKey = 'yingzuo.draft.last-selection';

export function draftStartupPreference(storage?: Pick<Storage, 'getItem'>): DraftStartupPreference {
  try {
    const current = (storage ?? localStorage).getItem(startupKey);
    return current === 'blank' || current === 'choose' ? current : 'restore';
  } catch { return 'restore'; }
}

export function storeDraftStartup(preference: DraftStartupPreference) {
  try { localStorage.setItem(startupKey, preference); }
  catch { /* The current window keeps the preference if its display storage is unavailable. */ }
}

const id=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
export function storedDraftTarget(value:unknown):DraftTarget|undefined {
  const target=value as DraftTarget|null;
  if(!id(target?.draftId)||!target.scope)return;
  const scope=target.scope;
  if(scope.kind==='single')return {draftId:target.draftId,scope:{kind:'single'}};
  if(scope.kind==='localEdit'&&id(scope.creationId)&&id(scope.baseAssetId))
    return {draftId:target.draftId,scope:{kind:'localEdit',creationId:scope.creationId,baseAssetId:scope.baseAssetId}};
  if((scope.kind==='seriesGlobal'||scope.kind==='seriesShot')&&id(scope.planId)&&Number.isSafeInteger(scope.planRevision)&&
    scope.planRevision>=1){
    const series={planId:scope.planId,planRevision:scope.planRevision};
    if(scope.kind==='seriesGlobal')return {draftId:target.draftId,scope:{kind:scope.kind,...series}};
    if(id(scope.shotId))return {draftId:target.draftId,scope:{kind:scope.kind,...series,shotId:scope.shotId}};
  }
}

export function lastDraftSelection(storage?:Pick<Storage,'getItem'>):DraftTarget|undefined {
  try { return storedDraftTarget(JSON.parse((storage??localStorage).getItem(lastKey) ?? 'null')); }
  catch { return undefined; }
}

export function shouldOpenDraftStartup(storage?:Pick<Storage,'getItem'>):boolean {
  return draftStartupPreference(storage)!=='restore'||!!lastDraftSelection(storage);
}

export function rememberDraftSelection(selection: DraftTarget) {
  try { localStorage.setItem(lastKey, JSON.stringify(selection)); }
  catch { /* Per-window selections continue to live in sessionStorage. */ }
}
