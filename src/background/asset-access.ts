import {canViewCategoryMaterialAsset,type CategoryImageMeta,type CategoryMaterial} from './category-reverse-actions';
import {dataUrl} from './images';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import type {AssetMeta} from '../shared/types';
import type {Store} from './store';

type ImagePurpose='thumbnail'|'preview'|'download'|'color-source';
export type AgentAssetPurpose='inspect'|'synthetic-export';

export function classificationMarker(asset:AssetMeta):unknown{
 return (asset as CategoryImageMeta).categoryReverseMaterial;
}

/** Asset metadata uses the same source/preview evidence as the local classified thumbnail. */
export async function allowsAgentAssetMetadata(db:Pick<Store,'get'>,asset:AssetMeta,purpose:AgentAssetPurpose):Promise<boolean>{
 if(asset.deletedAt!==undefined)return false;
 const marker=(asset as CategoryImageMeta).categoryReverseMaterial;
 if(marker===undefined)return true;
 if(purpose!=='inspect'||marker?.referenceOnly!==false||typeof marker.key!=='string')return false;
 try{
  const material=(await db.get('meta',marker.key))?.value as CategoryMaterial|undefined;
  if(material?.listed!==true)return false;
  if(!(await db.get('images',asset.id))?.thumb?.size)return false;
  return await canViewCategoryMaterialAsset(db,asset);
 }catch{
  // A malformed or unavailable permission record must have the same outcome as a missing asset.
  return false;
 }
}
const unavailable=()=>Error('图片不可读取');

async function authorizeImage(db:Store,id:string,purpose:ImagePurpose){
 const asset=await db.get('assets',id) as CategoryImageMeta|undefined;
 if(!asset)throw unavailable();
 if(asset.categoryReverseMaterial){
  if(purpose==='download')throw Error('分类素材原图下载尚无可核对的授权');
  if(purpose==='color-source')throw Error('分类素材尚无色彩处理授权');
  if(!await canViewCategoryMaterialAsset(db,asset))throw unavailable();
 }
 return asset;
}

export async function assertAssetAllowsColor(db:Store,id:string){
 await authorizeImage(db,id,'color-source');
}

/** Ordinary images keep both original preview and download. Classified images are previewed at thumbnail size. */
export async function readAssetImage(db:Store,id:string,purpose:ImagePurpose):Promise<{url:string}>{
 const asset=await authorizeImage(db,id,purpose);
 const image=await db.get('images',id);
 if(!image)throw Error('找不到图片');
 const url=await dataUrl(purpose==='thumbnail'||asset.categoryReverseMaterial?image.thumb:image.blob);
 const current=await authorizeImage(db,id,purpose);
 const oldMarker=asset.categoryReverseMaterial,newMarker=current.categoryReverseMaterial;
 if(current.createdAt!==asset.createdAt||current.deletedAt!==asset.deletedAt||
    oldMarker?.key!==newMarker?.key||oldMarker?.referenceOnly!==newMarker?.referenceOnly)throw unavailable();
 return {url};
}

/** Add to the draft transaction for the IDs introduced or enabled by an ordinary reference action. */
export function guardOrdinaryReferenceAssets(ids:readonly string[]):Parameters<Store['write']>[0]{
 const guards:Parameters<Store['write']>[0]=[];
 const missing=()=>Error('这张参考图已不可用，请重新选择');
 for(const id of new Set(ids)){
  if(typeof id!=='string'||!id.trim())throw missing();
  guards.push({table:'assets',id,update:(row:AssetMeta|undefined)=>{
   if(!row||row.deletedAt)throw missing();
   if(isClassifiedAsset(row))throw Error('分类素材须通过已授权的分类结果采用，请重新选择');
  }},{table:'images',id,update:(row:{blob:Blob}|undefined)=>{
   if(!row?.blob?.size)throw missing();
  }});
 }
 return guards;
}

/** Apply metadata edits to the latest rows. In particular, never recreate an asset already purged. */
export async function updateAssetMetadata(db:Store,ids:unknown,patch:unknown){
 if(!Array.isArray(ids)||ids.length>1000||ids.some(id=>typeof id!=='string'||!id))
  throw Error('请选择有效图片');
 if(patch!=null&&(typeof patch!=='object'||Array.isArray(patch)))throw Error('图片资料更新无效');
 const fields=(patch??{}) as Record<string,unknown>;
 const favorite=typeof fields.favorite==='boolean'?fields.favorite:undefined;
 const collection=typeof fields.collection==='string'?fields.collection.slice(0,100):undefined;
 const tags=Array.isArray(fields.tags)?fields.tags.filter((tag:unknown)=>typeof tag==='string').slice(0,30):undefined;
 const changeRecycled=Object.hasOwn(fields,'deletedAt');
 if(favorite===undefined&&collection===undefined&&!tags&&!changeRecycled)return;
 await db.write([...new Set<string>(ids)].map(id=>({table:'assets' as const,id,update:(asset:CategoryImageMeta|undefined)=>{
  if(!asset)return;
  if(favorite!==undefined)asset.favorite=favorite;
  if(collection!==undefined)asset.collection=collection;
  if(tags)asset.tags=tags;
  if(changeRecycled)asset.deletedAt=fields.deletedAt?Date.now():undefined;
  return asset;
 }})));
}
