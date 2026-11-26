import {LOCAL_IMAGE_BYTES} from '../shared/types';
const text=(bytes:Uint8Array,start:number,end:number)=>String.fromCharCode(...bytes.subarray(start,end));
/** File extensions and server Content-Type are hints; inspect the image bytes. */
export function imageFormat(bytes:Uint8Array):string|undefined {
 if(bytes.length>=33&&[137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x)&&text(bytes,12,16)==='IHDR')return 'image/png';
 if(bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if(bytes.length>=20&&text(bytes,0,4)==='RIFF'&&text(bytes,8,12)==='WEBP')return 'image/webp';
 if(['GIF87a','GIF89a'].includes(text(bytes,0,6)))return 'image/gif';
 if(bytes.length>=24&&text(bytes,4,8)==='ftyp'&&/avif|avis/.test(text(bytes,8,Math.min(bytes.length,64))))return 'image/avif';
}
function completeContainer(bytes:Uint8Array,mime:string):boolean {
 if(mime==='image/png')return text(bytes,bytes.length-8,bytes.length-4)==='IEND';
 if(mime==='image/jpeg')return bytes.at(-2)===255&&bytes.at(-1)===217;
 if(mime==='image/webp')return new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(4,true)+8===bytes.length&&['VP8 ','VP8L','VP8X'].includes(text(bytes,12,16));
 return false;
}
export async function normalizeImage(blob:Blob,limit=LOCAL_IMAGE_BYTES):Promise<Blob> {
 if(!blob.size||blob.size>limit)throw new Error('图片为空或超过大小限制');
 const bytes=new Uint8Array(await blob.arrayBuffer()),mime=imageFormat(bytes);if(!mime)throw new Error('无法识别图片内容，请将原图另存为 PNG、JPG 或 WebP 后重试');
 if(completeContainer(bytes,mime))return blob.type===mime?blob:new Blob([bytes],{type:mime});
 // Normalize browser-readable legacy containers and AVIF/GIF to a static PNG.
 // Strict decoding and hash checks remain enforced by the native host.
 let bitmap:ImageBitmap;try{bitmap=await createImageBitmap(new Blob([bytes],{type:mime}));}catch{throw new Error('浏览器无法解码这张图片，请另存为 PNG、JPG 或 WebP 后重试');}
 try{if(bitmap.width*bitmap.height>64000000)throw new Error('图片像素超过6400万，请缩小后重试');const canvas=new OffscreenCanvas(bitmap.width,bitmap.height);canvas.getContext('2d')!.drawImage(bitmap,0,0);const normalized=await canvas.convertToBlob({type:'image/png'});if(normalized.size>limit)throw new Error('转换后的图片超过20MB，请缩小图片后重试');return normalized;}finally{bitmap.close();}
}
