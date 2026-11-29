import type {RegisteredMedia} from '../shared/registered-media';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import type {AssetMeta} from '../shared/types';
import {dataUrl,sha256} from './images';
import type {Store} from './store';

type ImageRow={id:string;blob:Blob;thumb:Blob};
type Operations=Parameters<Store['write']>[0];

const unavailable=()=>Error('所选本地图片或来源已不可用');
const digest=async(blob:Blob)=>sha256(new Uint8Array(await blob.arrayBuffer()));

export function matchesLocalMedia(asset:AssetMeta|undefined,media:RegisteredMedia){
 return !!asset&&asset.id===media.assetId&&asset.createdAt===media.createdAt&&asset.kind===media.kind&&
  asset.deletedAt===undefined&&!asset.sourceUrl&&!asset.pageUrl&&!isClassifiedAsset(asset);
}

async function matchesImage(image:ImageRow|undefined,media:RegisteredMedia){
 if(!image?.blob?.size||!image.thumb?.size)return false;
 const [original,thumbnail]=await Promise.all([digest(image.blob),digest(image.thumb)]);
 return original===media.originalSha256&&thumbnail===media.thumbnailSha256;
}

export async function captureLocalMedia(db:Store,id:string):Promise<RegisteredMedia>{
 if(typeof id!=='string'||!id.trim())throw unavailable();
 const [asset,image]=await Promise.all([db.get('assets',id),db.get('images',id)]);
 if(!asset||!image?.blob?.size||!image.thumb?.size)throw unavailable();
 const base={assetId:id,createdAt:asset.createdAt,kind:asset.kind,originalSha256:'',thumbnailSha256:''};
 if(!matchesLocalMedia(asset,base))throw unavailable();
 const [originalSha256,thumbnailSha256]=await Promise.all([digest(image.blob),digest(image.thumb)]);
 return {...base,originalSha256,thumbnailSha256};
}

/** Compare the actual blob bytes again, inside the transaction that creates a persistent relationship. */
export function guardLocalMedia(media:RegisteredMedia):Operations{
 return [
  {table:'assets',id:media.assetId,update:(asset:AssetMeta|undefined)=>{if(!matchesLocalMedia(asset,media))throw unavailable();}},
  {table:'images',id:media.assetId,verifyContent:async(image:ImageRow|undefined)=>{if(!await matchesImage(image,media))throw unavailable();}},
 ];
}

/** Only for an already approved local display. The original download path remains independent. */
export async function readRegisteredThumbnail(db:Store,media:RegisteredMedia):Promise<string|null>{
 const [asset,image]=await Promise.all([db.get('assets',media.assetId),db.get('images',media.assetId)]);
 if(!matchesLocalMedia(asset,media)||!image||!await matchesImage(image,media))return null;
 const url=await dataUrl(image.thumb);
 const latestImage=await db.get('images',media.assetId);
 if(!await matchesImage(latestImage,media))return null;
 return matchesLocalMedia(await db.get('assets',media.assetId),media)?url:null;
}
