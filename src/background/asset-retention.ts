import {retainsSeriesFinalAsset} from './series-final';
import {retainsSeriesDependencyAsset} from './series-dependencies';
import {retainsRegisteredMedia} from './registered-media-relations';
import {requireArchivedReferenceIds} from '../shared/archived-references';
import type {CharacterCard,Creation,GenerationInputs,IdentitySnapshot,Job,Preferences,Snapshot,WorkbenchDraft} from '../shared/types';
import {categoryCatalogPrefix,type CategoryImageMeta,type CategoryMaterial} from './category-reverse-actions';
import {compatibilityDrafts,legacyCopyKey} from './legacy-draft-copy';
import {lookDraftId,type Ledger} from './look-draft';
import type {Store} from './store';

type Operations=Parameters<Store['write']>[0];
type DraftContext={draft?:WorkbenchDraft;prefs:Pick<Preferences,'quick'>};
type Meta={id:string;value:unknown};
const retained=()=>new Error('这张图片仍被草稿、人物卡或创作记录引用，已保留');
const stale=()=>new Error('图片或引用记录已变化，请刷新后重新操作');

function inputsUse(inputs:GenerationInputs|undefined,id:string){
 return inputs?.decomposeId===id||inputs?.whiteId===id||inputs?.sketchId===id||inputs?.depthId===id||
  inputs?.extraSourceIds?.includes(id)||inputs?.extraDecomposeIds?.includes(id)||inputs?.extraWhiteIds?.includes(id)||inputs?.otherReferences?.some(group=>group.assetIds.includes(id));
}
function identityUses(identity:IdentitySnapshot|undefined,id:string){
 return identity?.referenceIds.includes(id)||identity?.sourceAssetId===id||
  identity?.portraitAssetId===id||identity?.portraitAssetIds?.includes(id);
}
function snapshotUses(snapshot:Snapshot,id:string){
 return snapshot.sourceId===id||snapshot.initialSourceId===id||inputsUse(snapshot.inputs,id)||
  identityUses(snapshot.identity,id)||snapshot.additionalIdentities?.some(person=>identityUses(person,id))||
  snapshot.modificationReferences?.some(entry=>entry.assetId===id)||
  snapshot.frozenLook?.attachments.some(entry=>entry.asset.id===id);
}
function retainedByClassified(rows:Meta[],id:string){
 return rows.some(row=>{
  if(row.id.startsWith(categoryCatalogPrefix)){
   const material=row.value as CategoryMaterial|undefined;
   return !!material&&(material.assetId===id||
    material.sourceId===id&&(material.listed||!!material.assetId));
  }
  if(row.id.startsWith('categoryReverse:v1:output:')){
   const output=row.value as {sourceId?:string}|undefined;
   return output?.sourceId===id;
  }
  if(row.id.startsWith('categoryReverse:v1:batch:')){
   const record=row.value as {batch?:{sourceAssetId?:string;children?:{attempts?:{state:string}[]}[]}}|undefined;
   return record?.batch?.sourceAssetId===id&&record.batch.children?.some(child=>
    child.attempts?.some(attempt=>['queued','running','pendingCheck'].includes(attempt.state)));
  }
  return false;
 });
}

/** Prepare the existing recycle-bin operation. Retention checks and physical removal share one IndexedDB transaction. */
export async function prepareAssetPurge(db:Store,id:string,legacy:DraftContext):Promise<Operations>{
 const asset=await db.get('assets',id) as CategoryImageMeta|undefined;
 if(!asset?.deletedAt)throw new Error('请先移入回收站');
 if(asset.categoryReverseMaterial)throw new Error('分类素材的来源与收据仍需保留');

 const resultJobIds=new Set((await db.all('jobs')).filter(job=>job.resultIds.includes(id)).map(job=>job.id));
 let boundPreparationJobs:ReadonlySet<string>;
 const ops:Operations=[
  {table:'assets',id,update:(current:CategoryImageMeta|undefined)=>{
   if(!current?.deletedAt||current.deletedAt!==asset.deletedAt||current.creationId!==asset.creationId||
      current.categoryReverseMaterial)throw stale();
  }},
  // Check legacy reference shapes before reporting other retention reasons.
  {table:'creations',verifyAll:(creations:Creation[])=>{
   let archivedReferenceFound=false;
   for(const creation of creations){
    if(requireArchivedReferenceIds(creation.actualReferenceIds,'purge').includes(id))archivedReferenceFound=true;
   }
   if(archivedReferenceFound||creations.some(creation=>snapshotUses(creation.snapshot,id)||
    !!asset.creationId&&(creation.parentId===asset.creationId||creation.id===asset.creationId&&creation.assetId!==id)||
    creation.assetId===id&&creation.id!==asset.creationId))throw retained();
  }},
  {table:'meta',verifyAll:(rows:Meta[])=>{
   const authority=rows.find(row=>row.id===lookDraftId);
   const context=authority?authority.value as Ledger:legacy;
   if(!context?.prefs?.quick)throw stale();
   const drafts=compatibilityDrafts(rows.find(row=>row.id===legacyCopyKey)?.value);
   if(context.draft)drafts.push(context.draft);
   boundPreparationJobs=new Set(drafts.flatMap(draft=>Object.values(draft.preparationJobs??{})));
   if(drafts.some(draft=>draft.sourceId===id||inputsUse(draft.inputs,id))||
      inputsUse(context.prefs.quick.inputs,id)||context.prefs.quick.modificationReferences?.some(ref=>ref.assetId===id)||
      rows.some(row=>row.id.startsWith('p06:s1:draft:')&&(row.value as {sourceId?:string})?.sourceId===id)||
      retainedByClassified(rows,id)||retainsRegisteredMedia(rows,id)||retainsSeriesFinalAsset(rows,id)||
      retainsSeriesDependencyAsset(rows,id))throw retained();
  }},
  {table:'cards',verifyAll:(cards:CharacterCard[])=>{
   if(cards.some(card=>card.mainSourceId===id||card.faceDesign?.assetId===id||card.sourceIds.includes(id)||
      card.referenceAssetIds?.includes(id)||card.versions.some(version=>version.assetId===id)))throw retained();
  }},
  {table:'jobs',verifyAll:(jobs:Job[])=>{
   // The earlier meta request and this read are ordered within the same transaction.
   const results=new Set(jobs.filter(job=>job.resultIds.includes(id)).map(job=>job.id));
   if(jobs.some(job=>snapshotUses(job.snapshot,id)||job.dependencies?.some(dep=>results.has(dep.jobId))||
      !!asset.creationId&&job.snapshot.parentCreationId===asset.creationId)||
      [...results].some(jobId=>boundPreparationJobs.has(jobId)))throw retained();
   if([...results].some(jobId=>!resultJobIds.has(jobId)))throw stale();
  }},
  {table:'assets',id},
  {table:'images',id}
 ];
 if(asset.creationId)ops.push({table:'creations',id:asset.creationId});
 for(const jobId of resultJobIds)ops.push({table:'jobs',id:jobId,update:(current:Job|undefined)=>
  current?.resultIds.includes(id)?{...current,resultIds:current.resultIds.filter(resultId=>resultId!==id)}:undefined});
 return ops;
}
