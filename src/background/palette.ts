import {samplePalette} from '../shared/palette';
import {assertAssetAllowsColor} from './asset-access';
import type {Store} from './store';
export async function sourcePalette(db:Store,id:string){
 await assertAssetAllowsColor(db,id);
 const asset=await db.get('images',id);
 if(!asset)throw new Error('无法读取色卡对应的样片');
 const image=await createImageBitmap(asset.thumb);
 try{
  const factor=Math.min(1,96/Math.max(image.width,image.height));
  const canvas=new OffscreenCanvas(Math.max(1,Math.round(image.width*factor)),Math.max(1,Math.round(image.height*factor)));
  const context=canvas.getContext('2d',{willReadFrequently:true});
  if(!context)throw new Error('浏览器无法读取样片颜色');
  context.drawImage(image,0,0,canvas.width,canvas.height);
  const colors=samplePalette(context.getImageData(0,0,canvas.width,canvas.height).data);
  if(!colors.length)throw new Error('样片没有可提取的可见颜色');
  return colors;
 }finally{image.close();}
}

