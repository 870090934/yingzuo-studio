import {clamp,colorName,fromPolar,polar,rgb,toHex,type Palette,type Triple} from './color';
// D65 sRGB, Ottosson's OKLab transform. Input channels are encoded, not linear.
const linear=(x:number)=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
const encode=(x:number)=>x<=.0031308?12.92*x:1.055*Math.pow(x,1/2.4)-.055;
export function lab([r,g,b]:Triple):Triple{
 r=linear(r/255);g=linear(g/255);b=linear(b/255);
 const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
 return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s];
}
export function labRgb([L,a,b]:Triple):Triple{
 const l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3,s=(L-.0894841775*a-1.291485548*b)**3;
 return [4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s].map(encode) as Triple;
}
export function lch(hex:string):Triple{const [l,a,b]=lab(rgb(hex));return [l,Math.hypot(a,b),(Math.atan2(b,a)*180/Math.PI+360)%360];}
export function fromLch([l,c,h]:Triple){
 if(![l,c,h].every(Number.isFinite)||l<0||l>1||c<0||c>1||h<0||h>360)throw Error('OKLCH 范围为 L 0–1、C 0–1、h 0–360');
 const angle=h*Math.PI/180,at=(ch:number)=>labRgb([l,ch*Math.cos(angle),ch*Math.sin(angle)]);
 const valid=(cs:number[])=>cs.every(v=>v>=-.000002&&v<=1.000002);
 let cs=at(c);const mapped=!valid(cs);
 if(mapped){let lo=0,hi=c;for(let i=0;i<22;i++){const mid=(lo+hi)/2;if(valid(at(mid)))lo=mid;else hi=mid;}cs=at(lo);}
 return {hex:toHex(cs.map(x=>Math.round(clamp(x)*255)) as Triple),mapped};
}
export const adjustments=['旋转色相','明度','彩度','粉彩化','深色化','反相','向选色插值','按明度排序','感知去重'] as const;
export function adjust(p:Palette,op:typeof adjustments[number],amount:number,target:string):Palette{
 let colors=p.colors.map(c=>{
  if(c.locked)return c;
  const [h,s,v]=polar(c.hex,'HSV'),[L,C,H]=lch(c.hex);let hex=c.hex;
  switch(op){
   case '旋转色相':hex=fromPolar([(h+amount*1.8+360)%360,s,v],'HSV');break;
   case '明度':hex=fromLch([clamp(L+amount/100),C,H]).hex;break;
   case '彩度':hex=fromLch([L,clamp(C+amount/400),H]).hex;break;
   case '粉彩化':hex=fromLch([L+(1-L)*.55,C*.50,H]).hex;break;
   case '深色化':hex=fromLch([L*.65,C,H]).hex;break;
   case '反相':hex=toHex(rgb(hex).map(x=>255-x) as Triple);break;
   case '向选色插值':{const a=lab(rgb(hex)),b=lab(rgb(target));hex=toHex(labRgb(a.map((x,i)=>x+(b[i]-x)*clamp(amount/100)) as Triple).map(x=>Math.round(clamp(x)*255)) as Triple);break;}
  }
  return {...c,hex};
 });
 if(op==='按明度排序'){const unlocked=colors.filter(c=>!c.locked).sort((a,b)=>lch(a.hex)[0]-lch(b.hex)[0]);colors=colors.map(c=>c.locked?c:unlocked.shift()!);}
 if(op==='感知去重'){const seen=colors.filter(c=>c.locked).map(c=>lab(rgb(c.hex)));colors=colors.filter(c=>{if(c.locked)return true;const v=lab(rgb(c.hex));if(seen.some(x=>Math.hypot(...v.map((n,i)=>n-x[i]))<.025))return false;seen.push(v);return true;});}
 return {...p,colors};
}
export function paletteText(p:Palette,compact=false){const sum=p.colors.reduce((a,c)=>a+c.weight,0);if(!sum)throw Error('设计权重总和为零，请调整后再应用');
 if(compact)return '视觉主次：'+p.colors.map(c=>(c.role||'配色')+' '+c.hex+' '+Math.round(100*c.weight/sum)+'%').join('、');
 return '画面配色（相对视觉主次）：'+p.colors.map(c=>(c.role||'配色')+' '+(c.name||colorName(c.hex))+' '+c.hex+' '+Math.round(100*c.weight/sum)+'%').join('、');}
