import {canViewCategoryMaterialAsset,type CategoryImageMeta} from './category-reverse-actions';
import {dataUrl} from './images';
import type {Store} from './store';

type ImagePurpose='thumbnail'|'preview'|'download'|'color-source';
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
