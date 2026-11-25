import type {Asset} from '../shared/types';
import {uid} from '../shared/domain';
import {normalizeImage} from './image-format';
export const MAX_IMAGE_BYTES=20*1024*1024;
export async function sha256(bytes:Uint8Array):Promise<string>{const copy=Uint8Array.from(bytes);return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',copy))).map(n=>n.toString(16).padStart(2,'0')).join('');}
export function bytesToBase64(bytes:Uint8Array):string {let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s);}
export function base64ToBytes(value:string):Uint8Array{return Uint8Array.from(atob(value),c=>c.charCodeAt(0));}
export async function dataUrl(blob:Blob):Promise<string>{return `data:${blob.type};base64,${bytesToBase64(new Uint8Array(await blob.arrayBuffer()))}`;}
export function blobFromDataUrl(url:string):Blob{const m=/^data:((?:image\/(?:png|jpeg|jpg|webp|avif|gif)|application\/octet-stream)?);base64,([A-Za-z0-9+/=]+)$/.exec(url);if(!m||m[2].length>MAX_IMAGE_BYTES*1.4)throw new Error('仅支持20MB以内的图片');return new Blob([base64ToBytes(m[2]) as BlobPart],{type:m[1]});}
export async function makeAsset(blob:Blob,name:string,kind:Asset['kind']='source'):Promise<Asset>{
 const limit=kind==='source'?MAX_IMAGE_BYTES:32*1024*1024;blob=await normalizeImage(blob,limit);
 const image=await createImageBitmap(blob);
 if(image.width*image.height>64000000){image.close();throw new Error('图片像素过大，请使用6400万像素以内的图片');}
 const ratio=Math.min(1,360/Math.max(image.width,image.height));
 const canvas=new OffscreenCanvas(Math.max(1,Math.round(image.width*ratio)),Math.max(1,Math.round(image.height*ratio)));
 canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height);
 const thumb=await canvas.convertToBlob({type:'image/webp',quality:.78});
 const asset:Asset={id:uid(),kind,name:name.slice(0,160),mime:blob.type,width:image.width,height:image.height,size:blob.size,createdAt:Date.now(),favorite:false,tags:[],collection:'',blob,thumb};image.close();return asset;
}
export async function fetchImage(url:string):Promise<Blob>{
 const u=new URL(url);if(!['https:','http:'].includes(u.protocol))throw new Error('此图片地址不能直接采集，请使用截图或上传');
 const r=await fetch(u.href,{credentials:'omit',signal:AbortSignal.timeout(25000)});
 if(!r.ok)throw new Error(`取图失败（${r.status}），可改用截图或上传`);
 if(Number(r.headers.get('content-length')||0)>MAX_IMAGE_BYTES)throw new Error('图片超过20MB');
 const type=(r.headers.get('content-type')||'').split(';')[0].toLowerCase();if(type&&!['image/png','image/jpeg','image/jpg','image/webp','image/avif','image/gif','application/octet-stream'].includes(type))throw new Error('此地址没有返回可用图片，请使用截图或上传');
 const reader=r.body?.getReader();if(!reader)throw new Error('图片响应为空');const chunks:Uint8Array[]=[];let total=0;
 while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_IMAGE_BYTES){await reader.cancel();throw new Error('图片超过20MB');}chunks.push(value);}
 return new Blob(chunks as BlobPart[],{type});
}
