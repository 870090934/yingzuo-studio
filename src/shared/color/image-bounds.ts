// Inspect raster headers before allocating a display bitmap. JPEG SOF gives the stored axes;
 // EXIF orientation may exchange them but cannot change the pixel budget.
export async function checkImage(blob:Blob){
 if(blob.size>32*1024*1024)throw Error('图片超过 32 MiB');
 const b=new Uint8Array(await blob.slice(0,Math.min(blob.size,4*1024*1024)).arrayBuffer()),d=new DataView(b.buffer);
 const id=(off:number,n:number)=>String.fromCharCode(...b.subarray(off,off+n));
 let w=0,h=0;
 if(b.length>=24&&b[0]===137&&id(1,3)==='PNG'&&id(12,4)==='IHDR'){w=d.getUint32(16);h=d.getUint32(20);}
 else if(b.length>=30&&id(0,4)==='RIFF'&&id(8,4)==='WEBP'){
  const kind=id(12,4);
  if(kind==='VP8X'){w=1+b[24]+256*b[25]+65536*b[26];h=1+b[27]+256*b[28]+65536*b[29];}
  else if(kind==='VP8 '){w=d.getUint16(26,true)&16383;h=d.getUint16(28,true)&16383;}
  else if(kind==='VP8L'&&b[20]===47){const dims=d.getUint32(21,true);w=1+(dims&16383);h=1+((dims>>>14)&16383);}
 }else if(b[0]===255&&b[1]===216){
  for(let i=2;i+8<b.length;){if(b[i++]!==255)break;while(b[i]===255)i++;const marker=b[i++];
   if(marker===218||marker===217)break;if(marker===1||(marker>=208&&marker<=215))continue;
   if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)){h=d.getUint16(i+3);w=d.getUint16(i+5);break;}
   const length=d.getUint16(i);if(length<2)break;i+=length;
  }
 }
 if(!w||!h)throw Error('无法验证图像尺寸，请使用 PNG、JPEG 或 WebP 静态图');
 if(w*h>40_000_000)throw Error('原图超过 4000 万像素');return {width:w,height:h};
}
