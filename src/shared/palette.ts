export interface PaletteColor {hex:string; percent:number; role:string}
type Bin={count:number;r:number;g:number;b:number};
const average=(sum:number,count:number)=>Math.round(sum/count);
const distance=(a:Bin,b:Bin)=>2*(a.r-b.r)**2+4*(a.g-b.g)**2+3*(a.b-b.b)**2;
// Measured colors arrive in descending pixel-share order. Roles remain editable design defaults.
export function sampledColorRole(rank:number,r:number,g:number,b:number){
 if(rank===0)return '主色';
 const luma=0.2126*r+0.7152*g+0.0722*b;
 if(luma<55)return '暗部色';
 if(luma>200)return '高光色';
 return rank===1?'辅色':'点缀色';
}

/** Quantize the thumbnail, then assign every visible pixel bin to the nearest representative. */
export function samplePalette(pixels:Uint8ClampedArray):PaletteColor[]{
 const bins=new Map<number,Bin>();
 for(let i=0;i<pixels.length;i+=4){
  const [r,g,b,alpha]=pixels.subarray(i,i+4);
  if(alpha<32)continue;
  const key=(r>>4)*256+(g>>4)*16+(b>>4);
  const bin=bins.get(key)??{count:0,r:0,g:0,b:0};
  bin.count+=alpha;bin.r+=r*alpha;bin.g+=g*alpha;bin.b+=b*alpha;bins.set(key,bin);
 }
 const colors=[...bins.values()].sort((a,b)=>b.count-a.count);
 for(const c of colors){c.r/=c.count;c.g/=c.count;c.b/=c.count;}
 if(!colors.length)return [];
 const seeds=[colors[0]];
 while(seeds.length<6){
  let best:Bin|undefined,bestScore=0;
  for(const c of colors){
   const diff=Math.min(...seeds.map(seed=>distance(c,seed)));
   const score=c.count*diff;
   if(diff>1200&&score>bestScore){best=c;bestScore=score;}
  }
  if(!best)break;
  seeds.push(best);
 }
 const clusters=seeds.map(()=>({count:0,r:0,g:0,b:0}));
 for(const c of colors){
  let index=0;
  for(let k=1;k<seeds.length;k++)if(distance(c,seeds[k])<distance(c,seeds[index]))index=k;
  const a=clusters[index];a.count+=c.count;a.r+=c.r*c.count;a.g+=c.g*c.count;a.b+=c.b*c.count;
 }
 const total=clusters.reduce((sum,c)=>sum+c.count,0);
 clusters.sort((a,b)=>b.count-a.count);
 return clusters.map((c,i)=>{
  const rgb={count:c.count,r:average(c.r,c.count),g:average(c.g,c.count),b:average(c.b,c.count)};
  const hex='#'+[rgb.r,rgb.g,rgb.b].map(channel=>channel.toString(16).padStart(2,'0')).join('').toUpperCase();
  return {hex,percent:Math.round(1000*c.count/total)/10,role:sampledColorRole(i,rgb.r,rgb.g,rgb.b)};
 });
}
export function validatePalette(value:unknown):value is PaletteColor[]{
 return Array.isArray(value)&&value.length>0&&value.length<=6&&value.every(c=>/^#[0-9a-f]{6}$/i.test(c?.hex)&&Number.isFinite(c.percent)&&c.percent>=0&&c.percent<=100&&['主色','暗部色','高光色','辅色','点缀色'].includes(c.role));
}

