import {checkImage} from '../../shared/color/image-bounds';
import {analyze} from '../../shared/color/analysis';
import {grade,protectionMask} from '../../shared/color/grading';
import {toHex,type Triple} from '../../shared/color/color';
self.onmessage=async({data:m})=>{
 let bitmap:ImageBitmap|undefined;
 try{
  await checkImage(m.blob);
  bitmap=await createImageBitmap(m.blob,{imageOrientation:'from-image',colorSpaceConversion:'default'});
  const {width:w,height:h}=bitmap;if(w*h>40_000_000)throw Error('图片超过 4000 万像素');
  const side=m.kind==='pick'?m.size:m.kind==='export'?Math.max(w,h):Math.min(1024,m.side),factor=Math.min(1,side/Math.max(w,h));
  const width=m.kind==='pick'?Math.min(w,side):Math.max(1,Math.round(w*factor)),height=m.kind==='pick'?Math.min(h,side):Math.max(1,Math.round(h*factor));
  const surface=new OffscreenCanvas(width,height),ctx=surface.getContext('2d',{willReadFrequently:true,colorSpace:'srgb'})!;
  if(m.kind==='pick'){
   const x=Math.max(0,Math.min(w-width,Math.floor(m.x*w)-Math.floor(width/2))),y=Math.max(0,Math.min(h-height,Math.floor(m.y*h)-Math.floor(height/2)));
   ctx.drawImage(bitmap,x,y,width,height,0,0,width,height);
   const d=ctx.getImageData(0,0,width,height).data,a=[0,0,0];let sum=0;for(let i=0;i<d.length;i+=4){sum+=d[i+3];a.forEach((_,j)=>a[j]+=d[i+j]*d[i+3]);}
   if(!sum)throw Error('取样点完全透明');self.postMessage({hex:toHex(a.map(n=>Math.round(n/sum)) as Triple)});return;
  }
  ctx.drawImage(bitmap,0,0,width,height);const pixels=ctx.getImageData(0,0,width,height);
  if(m.kind==='analyze'){self.postMessage({analysis:analyze(pixels.data,width,height,m.region,m.count),original:[w,h]});return;}
  const start=performance.now(),out=(m.kind==='mask'?protectionMask:grade)(pixels.data,width,height,m.recipe);
  pixels.data.set(out);ctx.putImageData(pixels,0,0);const elapsed=performance.now()-start;
  self.postMessage({blob:await surface.convertToBlob({type:'image/png'}),elapsed,width,height});
 }catch(e){self.postMessage({error:(e as Error).message});}finally{bitmap?.close();}
};
