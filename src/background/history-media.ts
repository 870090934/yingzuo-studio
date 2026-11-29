import {isArchivedReferenceList} from '../shared/archived-references';
import type {HistoryMedia,HistoryMediaRequest} from '../shared/history-media';
import type {Creation} from '../shared/types';
import {readAssetImage} from './asset-access';
import {canViewCategoryMaterialAsset} from './category-reverse-actions';
import type {Store} from './store';

function linked(creation:Creation|undefined,workAssetId:string):creation is Creation {
 return creation?.assetId===workAssetId;
}

/** Reopens the exact historical relation. Current selections and inferred delivery play no part. */
export async function readHistoryMedia(db:Store,request:HistoryMediaRequest):Promise<HistoryMedia> {
 const {creationId,workAssetId,slot,thumbnail}=request??{};
 if(typeof creationId!=='string'||!creationId||typeof workAssetId!=='string'||!workAssetId||typeof thumbnail!=='boolean'||
    !slot||!['work','parent','archived','modification'].includes(slot.kind))throw Error('作品历史图片请求无效');
 if((slot.kind==='archived'||slot.kind==='modification')&&(!Number.isSafeInteger(slot.index)||slot.index<0))throw Error('作品历史图片位置无效');

 async function resolve() {
  const [creation,work]=await Promise.all([db.get('creations',creationId),db.get('assets',workAssetId)]);
  if(!linked(creation,workAssetId)||!work||work.deletedAt!==undefined||work.creationId&&work.creationId!==creation.id||
     !await canViewCategoryMaterialAsset(db,work))return {status:'unavailable'} as const;
  if(slot.kind==='work')return {assetId:workAssetId};
  if(slot.kind==='parent') {
   const parent=creation.parentId&&await db.get('creations',creation.parentId);
   return parent?{assetId:parent.assetId,parentId:parent.id}:{status:'unknown'} as const;
  }
  if(slot.kind==='archived') {
   if(!isArchivedReferenceList(creation.actualReferenceIds))return {status:'unknown'} as const;
   const assetId=creation.actualReferenceIds[slot.index];
   return assetId?{assetId}:{status:'unavailable'} as const;
  }
  const assetId=creation.snapshot?.modificationReferences?.[slot.index]?.assetId;
  return typeof assetId==='string'&&assetId?{assetId}:{status:'unknown'} as const;
 }

 const selection=await resolve();
 if('status' in selection)return {status:selection.status!};
 const {assetId,parentId}=selection;
 const asset=await db.get('assets',assetId);
 if(!asset||asset.deletedAt!==undefined||parentId&&asset.creationId&&asset.creationId!==parentId)return {status:'unavailable'};
 try {
  const image=await readAssetImage(db,assetId,thumbnail?'thumbnail':'preview');
  const [current,latest]=await Promise.all([resolve(),db.get('assets',assetId)]);
  if(current.assetId!==assetId||current.parentId!==parentId||!latest||latest.deletedAt!==undefined||
     latest.createdAt!==asset.createdAt||latest.creationId!==asset.creationId||!await canViewCategoryMaterialAsset(db,latest))return {status:'unavailable'};
  return {status:'available',assetId,name:latest.name,url:image.url};
 }catch {
  return {status:'unavailable'};
 }
}
