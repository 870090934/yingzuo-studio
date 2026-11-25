import {extractColors,type Region} from './extract';
import {clamp} from './color';
export const fullRegion:Region={x:0,y:0,w:1,h:1};
export function pixelRegion(r:Region,w:number,h:number){
 const x=Math.min(w-1,Math.floor(clamp(r.x)*w)),y=Math.min(h-1,Math.floor(clamp(r.y)*h));
 return {x,y,w:Math.max(1,Math.ceil(clamp(r.x+r.w)*w)-x),h:Math.max(1,Math.ceil(clamp(r.y+r.h)*h)-y)};
}
export function analyze(data:Uint8ClampedArray,width:number,height:number,region:Region,count:number){
 const box=pixelRegion(region,width,height),bins=(n:number)=>new Float64Array(n);
 const hist=[bins(256),bins(256),bins(256),bins(256)],vector=bins(128*128),wave=bins(256*128),hues=bins(36),saturation=bins(10),tones=bins(3);
 let total=0,neutral=0;
 for(let y=box.y;y<box.y+box.h;y++)for(let x=box.x;x<box.x+box.w;x++){
  const i=(y*width+x)*4,a=data[i+3]/255;if(!a)continue;total+=a;
  const r=data[i],g=data[i+1],b=data[i+2],Y=.2126*r+.7152*g+.0722*b,hi=Math.max(r,g,b),d=hi-Math.min(r,g,b),sat=hi?d/hi:0;
  hist[0][r]+=a;hist[1][g]+=a;hist[2][b]+=a;hist[3][Math.round(Y)]+=a;
  vector[Math.round(clamp(.5-(r-Y)/(1.5748*255))*127)*128+Math.round(clamp(.5+(b-Y)/(1.8556*255))*127)]+=a;
  wave[Math.round((1-Y/255)*127)*256+Math.floor(255*x/Math.max(1,width-1))]+=a;
  if(sat<.06)neutral+=a;else{const h=((hi===r?(g-b)/d:hi===g?(b-r)/d+2:(r-g)/d+4)*60+360)%360;hues[Math.floor(h/10)]+=a;}
  saturation[Math.min(9,Math.floor(sat*10))]+=a;tones[Y<85?0:Y<170?1:2]+=a;
 }
 if(!total)throw Error('所选区域完全透明，没有可统计的颜色');
 const colors=extractColors(data,width,height,box,count).map(c=>({hex:c.hex,percent:100*c.weight/total}));
 return {version:'oklab-1',width,height,box,total,colors,hist,vector,wave,hues,saturation,neutral,tones};
}
export type Analysis=ReturnType<typeof analyze>;
