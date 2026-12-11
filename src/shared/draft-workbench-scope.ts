import type {DraftScope,DraftTarget} from './draft-target';

export function draftAtWorkbenchScope(target:DraftTarget,scope:DraftScope|undefined):DraftTarget|undefined {
  if(!scope)return target;
  const available=target.scope;
  if(scope.kind==='single')return available.kind==='single'?{draftId:target.draftId,scope}:undefined;
  if(scope.kind==='localEdit')return available.kind==='localEdit'&&available.creationId===scope.creationId&&
    available.baseAssetId===scope.baseAssetId?{draftId:target.draftId,scope}:undefined;
  if(available.kind!=='seriesGlobal'&&available.kind!=='seriesShot')return;
  if(available.planId!==scope.planId||available.planRevision!==scope.planRevision)return;
  if(available.kind==='seriesShot'&&(scope.kind!=='seriesShot'||available.shotId!==scope.shotId))return;
  return {draftId:target.draftId,scope};
}
