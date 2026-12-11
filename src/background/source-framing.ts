import {categoryImageRatios,type CategoryImageRatio,type ImageDimensions} from '../shared/category-reverse-recipes';

export function sourceFraming(source:ImageDimensions){
 const aspect=source.width/source.height;
 const ratio=categoryImageRatios.reduce((closest,candidate)=>{
  const value=(ratio:CategoryImageRatio)=>{const [w,h]=ratio.split(':').map(Number);return Math.abs(Math.log(aspect*h/w));};
  return value(candidate)<value(closest)?candidate:closest;
 });
 const [w,h]=ratio.split(':').map(Number);
 const units=Math.max(Math.ceil(source.width/w),Math.ceil(source.height/h));
 const width=units*w,height=units*h;
 return {ratio,width,height,left:Math.floor((width-source.width)/2),top:Math.floor((height-source.height)/2)};
}

/** Adapt a temporary upload by extending the edges. The original image is kept intact. */
export async function padSourceFrame(blob:Blob,source:ImageDimensions){
 const frame=sourceFraming(source);
 if(frame.width===source.width&&frame.height===source.height)return blob;
 const image=await createImageBitmap(blob);
 try{
  const {width,height,left,top}=frame;
  if(image.width!==source.width||image.height!==source.height||width*height>64000000)throw Error('原图尺寸已变化，或适配后像素超过上限');
  const canvas=new OffscreenCanvas(width,height),ctx=canvas.getContext('2d')!;
  const right=width-left-image.width,bottom=height-top-image.height;
  ctx.drawImage(image,left,top);
  if(left)ctx.drawImage(image,0,0,1,image.height,0,top,left,image.height);
  if(right)ctx.drawImage(image,image.width-1,0,1,image.height,left+image.width,top,right,image.height);
  if(top)ctx.drawImage(canvas,0,top,width,1,0,0,width,top);
  if(bottom)ctx.drawImage(canvas,0,top+image.height-1,width,1,0,top+image.height,width,bottom);
  return canvas.convertToBlob({type:'image/png'});
 }finally{image.close();}
}

export async function restoreSourceFrame(blob:Blob,source:ImageDimensions,label:string){
 const image=await createImageBitmap(blob);
 try{
  const frame=sourceFraming(source);
  const roundingTolerance=Math.min(16,Math.max(1,image.width*0.012));
  if(Math.abs(image.width-image.height*frame.width/frame.height)>roundingTolerance)
   throw Error(`模型返回的${label}为 ${image.width} × ${image.height}，与请求画幅 ${frame.ratio} 不符，结果未入库。`);
  if(frame.width===source.width&&frame.height===source.height&&image.width*source.height===image.height*source.width)return blob;
  const canvas=new OffscreenCanvas(source.width,source.height),ctx=canvas.getContext('2d')!;
  const scaleX=image.width/frame.width,scaleY=image.height/frame.height;
  ctx.drawImage(image,frame.left*scaleX,frame.top*scaleY,source.width*scaleX,source.height*scaleY,0,0,source.width,source.height);
  return canvas.convertToBlob({type:'image/png'});
 }finally{image.close();}
}
