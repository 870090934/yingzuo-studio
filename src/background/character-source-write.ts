import {isClassifiedAsset} from '../shared/category-reverse-actions';
import type {CharacterCard} from '../shared/types';
import type {Store} from './store';

/**
 * Guard source links and save the card in the same transaction as the referenced assets.
 * Retained legacy attachments remain readable and can be removed when editing a card.
 */
export async function saveCharacterWithSources(db:Store,id:string,sourceIds:readonly string[],
 update:(current:CharacterCard|undefined)=>CharacterCard):Promise<CharacterCard>{
 const ops:Parameters<Store['write']>[0]=[];
 let retained:ReadonlySet<string>;
 let saved:CharacterCard|undefined;
 ops.push({table:'cards',id,update:(current:CharacterCard|undefined)=>{
  retained=new Set(current?.sourceIds??[]);
  saved=update(current);
  return saved;
 }});
 for(const sourceId of sourceIds){
  ops.push({table:'assets',id:sourceId,update:asset=>{
   if(!asset)throw Error('源照片不存在');
   // The earlier card read is part of the same transaction.
   if(retained.has(sourceId))return;
   if(asset.deletedAt)throw Error('源照片在回收站中，请恢复后再添加');
   if(isClassifiedAsset(asset))throw Error('分类素材未授权作为人物原照');
  }},{table:'images',id:sourceId,update:current=>{
   if(!current)throw Error('源照片不存在');
  }});
 }
 await db.write(ops);
 return saved!;
}

/** Confirm the specific previewed version only while its card and original image are still available. */
export async function confirmCharacterVersion(db:Store,id:string,versionId:string,
 expected?:{assetId:string;cardUpdatedAt:number}):Promise<CharacterCard>{
 const unavailable=()=>Error('人物卡或三视图已变化，请重新预览');
 const card=await db.get('cards',id);
 const version=card?.versions.find(item=>item.id===versionId);
 if(!card||card.deletedAt!==undefined||!version||
    expected&&(expected.assetId!==version.assetId||expected.cardUpdatedAt!==card.updatedAt))throw unavailable();
 let confirmed:CharacterCard|undefined;
 await db.write([
  {table:'assets',id:version.assetId,update:asset=>{
   if(!asset||asset.kind!=='portrait'||asset.deletedAt!==undefined||isClassifiedAsset(asset))throw unavailable();
  }},
  {table:'images',id:version.assetId,update:image=>{
   if(!image?.blob?.size)throw unavailable();
  }},
  {table:'cards',id,update:(current:CharacterCard|undefined)=>{
   const live=current?.versions.find(item=>item.id===versionId);
   if(!current||current.deletedAt!==undefined||current.createdAt!==card.createdAt||
      current.updatedAt!==card.updatedAt||live?.assetId!==version.assetId)throw unavailable();
   confirmed={...current,updatedAt:Date.now(),activeVersionId:versionId,referenceAssetIds:[version.assetId],
    versions:current.versions.map(item=>item.id===versionId?{...item,confirmed:true}:item)};
   return confirmed;
  }},
 ]);
 return confirmed!;
}
