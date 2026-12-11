import {canViewCategoryMaterialAsset,categoryMaterialAllows,type CategoryImageMeta,type CategoryMaterial} from './category-reverse-actions';
import {dataUrl} from './images';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import type {AssetMeta} from '../shared/types';
import type {Store} from './store';

type ImagePurpose='thumbnail'|'preview'|'detail'|'download'|'color-source';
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

async function allowsClassifiedDetail(db:Store,asset:CategoryImageMeta){
 const marker=asset.categoryReverseMaterial;
 if(marker?.referenceOnly!==false||asset.deletedAt!==undefined)return false;
 const material=(await db.get('meta',marker.key))?.value as CategoryMaterial|undefined;
 return material?.listed===true&&material.assetId===asset.id&&await categoryMaterialAllows(db,material,'archiveExport');
}

type ThumbnailEntry={url:Promise<string>;bytes:number};
type ThumbnailCache={version:number;bytes:number;entries:Map<string,ThumbnailEntry>};
const thumbnails=new WeakMap<Store,ThumbnailCache>();
async function imageUrl(db:Store,id:string,thumbnail:boolean){
 const image=await db.get('images',id);
 if(!image)throw Error('找不到图片');
 return dataUrl(thumbnail?image.thumb:image.blob);
}
function ordinaryThumbnail(db:Store,asset:AssetMeta){
 let cache=thumbnails.get(db);
 if(!cache||cache.version!==db.imageVersion){
  cache={version:db.imageVersion,bytes:0,entries:new Map()};
  thumbnails.set(db,cache);
 }
 const key=asset.id+'@'+asset.createdAt;
 const {entries}=cache;
 const cached=entries.get(key);
 if(cached){entries.delete(key);entries.set(key,cached);return cached.url;}
 const owner=cache;
 const drop=(id:string)=>{
  const entry=entries.get(id);
  if(entry){owner.bytes-=entry.bytes;entries.delete(id);}
 };
 if(entries.size>=96)drop(entries.keys().next().value!);
 const entry:ThumbnailEntry={bytes:0,url:imageUrl(db,asset.id,true)};
 entries.set(key,entry);
 void entry.url.then(url=>{
  if(entries.get(key)!==entry)return;
  entry.bytes=url.length*2;owner.bytes+=entry.bytes;
  while(owner.bytes>4*1024*1024)drop(entries.keys().next().value!);
 },()=>{if(entries.get(key)===entry)drop(key);});
 return entry.url;
}

/** Large local detail can read the original of a formally archived classified result. */
export async function readAssetImage(db:Store,id:string,purpose:ImagePurpose,attempt=0):Promise<{url:string;thumbnailOnly?:true}>{
 const asset=await authorizeImage(db,id,purpose);
 const oldMarker=asset.categoryReverseMaterial;
 const thumbnail=purpose==='thumbnail'||!!oldMarker&&!(purpose==='detail'&&await allowsClassifiedDetail(db,asset));
 const version=db.imageVersion;
 const url=await (thumbnail&&!oldMarker?ordinaryThumbnail(db,asset):imageUrl(db,id,thumbnail));
 const current=await authorizeImage(db,id,purpose);
 const newMarker=current.categoryReverseMaterial;
 if(current.createdAt!==asset.createdAt||current.deletedAt!==asset.deletedAt||
    oldMarker?.key!==newMarker?.key||oldMarker?.referenceOnly!==newMarker?.referenceOnly)throw unavailable();
 if(oldMarker&&!thumbnail&&!await allowsClassifiedDetail(db,current))throw unavailable();
 if(thumbnail&&!oldMarker&&db.imageVersion!==version){
  if(attempt===0)return readAssetImage(db,id,purpose,1);
  throw unavailable();
 }
 return {url,...(oldMarker&&thumbnail&&purpose!=='thumbnail'?{thumbnailOnly:true as const}:{})};
}

/** Add to the draft transaction for the IDs introduced or enabled by an ordinary reference action. */
export function guardOrdinaryReferenceAssets(ids:readonly string[],approvedClassifiedIds?:ReadonlySet<string>):Parameters<Store['write']>[0]{
 const guards:Parameters<Store['write']>[0]=[];
 const missing=()=>Error('这张参考图已不可用，请重新选择');
 for(const id of new Set(ids)){
  if(typeof id!=='string'||!id.trim())throw missing();
  guards.push({table:'assets',id,update:(row:AssetMeta|undefined)=>{
   if(!row||row.deletedAt)throw missing();
   if(isClassifiedAsset(row)&&!approvedClassifiedIds?.has(row.id))throw Error('分类素材须通过已授权的分类结果采用，请重新选择');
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
 const name=typeof fields.name==='string'&&fields.name.trim()?fields.name.trim().slice(0,100):undefined;
 const favorite=typeof fields.favorite==='boolean'?fields.favorite:undefined;
 const collection=typeof fields.collection==='string'?fields.collection.slice(0,100):undefined;
 const tags=Array.isArray(fields.tags)?fields.tags.filter((tag:unknown)=>typeof tag==='string').slice(0,30):undefined;
 const changeRecycled=Object.hasOwn(fields,'deletedAt');
 if(name===undefined&&favorite===undefined&&collection===undefined&&!tags&&!changeRecycled)return;
 await db.write([...new Set<string>(ids)].map(id=>({table:'assets' as const,id,update:(asset:CategoryImageMeta|undefined)=>{
  if(!asset)return;
  if(name!==undefined){asset.name=name;asset.titleEditedByUser=true;}
  if(favorite!==undefined)asset.favorite=favorite;
  if(collection!==undefined)asset.collection=collection;
  if(tags)asset.tags=tags;
  if(changeRecycled)asset.deletedAt=fields.deletedAt?Date.now():undefined;
  return asset;
 }})));
}
