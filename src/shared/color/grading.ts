import {clamp,type Triple} from './color';
import {fullRegion} from './analysis';
export const channels=['RGB','R','G','B'] as const;
export const zones=['shadow','mid','highlight','global'] as const;
export const bands=['红','橙','黄','绿','青','蓝','紫','洋红'] as const;
const anchors=[0,30,60,120,180,240,275,315];
export type Wheel={hue:number;strength:number;lightness:number};
type Range={hue:number;width:number;sMin:number;sMax:number;lMin:number;lMax:number;feather:number};
export type Lut={name:string;size:number;min:Triple;max:Triple;values:number[]};
export const modules=['base','wheels','curves','hsl','select','protect','lut'] as const;
export type Module=typeof modules[number];
export type Recipe={disabled?:Module[];schemaVersion:2;algorithmVersion:string;warmth?:number;temperature:number;tint:number;saturation:number;vibrance:number;balance:number;blend:number;wheels:Record<typeof zones[number],Wheel>;curves:Record<typeof channels[number],[number,number][]>;hsl:Triple[];select:Range&{shift:number;sat:number;light:number};protect:Range&{amount:number;rect:typeof fullRegion;regionOnly:boolean;maskMode?:'range'|'rectangle'|'intersection';spatialFeather?:number};lut?:Lut;lutStrength:number};
const range:Range={hue:30,width:32,sMin:.12,sMax:.9,lMin:.1,lMax:.95,feather:.15};
export function neutralRecipe():Recipe{
 const w=()=>({hue:0,strength:0,lightness:0}),line=():[number,number][]=>[[0,0],[1,1]];
 return {schemaVersion:2,algorithmVersion:'srgb-display-2',temperature:0,tint:0,saturation:0,vibrance:0,balance:0,blend:.5,wheels:{global:w(),shadow:w(),mid:w(),highlight:w()},curves:{RGB:line(),R:line(),G:line(),B:line()},hsl:bands.map(()=>[0,0,0]),select:{...range,shift:0,sat:0,light:0},protect:{...range,amount:0,rect:{...fullRegion},regionOnly:false},lutStrength:1};
}
function check(n:number,min:number,max:number){if(!Number.isFinite(n)||n<min||n>max)throw Error('调色参数越界或无效');}
export function resetModule(r:Recipe,k:Module):Recipe{
 const n=neutralRecipe();switch(k){
 case 'base':return {...r,warmth:0,temperature:0,tint:0,saturation:0,vibrance:0};
 case 'wheels':return {...r,wheels:n.wheels,balance:n.balance,blend:n.blend};
 case 'lut':return {...r,lut:undefined,lutStrength:0};
 case 'curves':return {...r,curves:n.curves};
 case 'hsl':return {...r,hsl:n.hsl};
 case 'select':return {...r,select:n.select};
 case 'protect':return {...r,protect:n.protect};
 }}
export function enabledRecipe(r:Recipe){return (r.disabled??[]).reduce(resetModule,r);}
export function validateRecipe(r:Recipe){
 if(r?.disabled&&(!Array.isArray(r.disabled)||r.disabled.some(k=>!modules.includes(k))))throw Error('调色模块开关无效');
 if(r?.schemaVersion!==2||!['srgb-display-1','srgb-display-2'].includes(r.algorithmVersion))throw Error('未知调色配方版本');
 for(const k of ['temperature','tint','saturation','vibrance','balance'] as const)check(r[k],-1,1);check(r.blend,0,1);check(r.lutStrength,0,1);
 for(const k of zones){const w=r.wheels[k];check(w.hue,0,360);check(w.strength,0,1);check(w.lightness,-1,1);}
 for(const k of channels){const pts=r.curves[k];if(!Array.isArray(pts)||pts.length<2||pts.length>64||pts[0][0]!==0||pts.at(-1)![0]!==1)throw Error('曲线需要左右端点');
  pts.forEach(([x,y],i)=>{check(x,0,1);check(y,0,1);if(i&&x<=pts[i-1][0])throw Error('曲线横坐标需严格递增');});}
 if(!Array.isArray(r.hsl)||r.hsl.length!==8||r.hsl.some(t=>!Array.isArray(t)||t.length!==3))throw Error('需要八个 HSL 色域');for(const t of r.hsl){check(t[0],-180,180);check(t[1],-100,100);check(t[2],-100,100);}
 for(const v of [r.select,r.protect]){check(v.hue,0,360);check(v.width,0,180);check(v.sMin,0,1);check(v.sMax,v.sMin,1);check(v.lMin,0,1);check(v.lMax,v.lMin,1);check(v.feather,0,1);}
 check(r.select.shift,-180,180);check(r.select.sat,-1,1);check(r.select.light,-1,1);check(r.protect.amount,0,1);
 if(typeof r.protect.regionOnly!=='boolean'||!r.protect.rect)throw Error('保护区域无效');for(const k of ['x','y','w','h'] as const)check(r.protect.rect[k],0,1);
 check(r.warmth??0,-1,1);check(r.protect.spatialFeather??0,0,1);if(r.protect.maskMode&&!['range','rectangle','intersection'].includes(r.protect.maskMode))throw Error('未知保护模式');
 if(r.lut)validateLut(r.lut);
 return r;
}
export function validateLut(l:Lut){
 if(!l||typeof l.name!=='string'||l.name.length>256||!Array.isArray(l.values)||!Array.isArray(l.min)||!Array.isArray(l.max))throw Error('LUT 文件无效');
 if(!Number.isInteger(l.size)||l.size<2||l.size>65||l.values.length!==3*l.size**3||!l.values.every(Number.isFinite)||l.min.length!==3||l.max.length!==3||l.min.some((n,i)=>!Number.isFinite(n)||!Number.isFinite(l.max[i])||l.max[i]<=n))throw Error('LUT 阶数、定义域或数据无效');
}
export function parseCube(text:string,name:string):Lut{
 if(text.length>16*1024*1024)throw Error('LUT 超过 16 MiB');
 const lut:Lut={name,size:0,min:[0,0,0],max:[1,1,1],values:[]};
 for(const line of text.split(/\r?\n/)){const s=line.split('#')[0].trim();if(!s||s.startsWith('TITLE '))continue;
  const parts=s.split(/\s+/);if(parts[0]==='LUT_3D_SIZE'&&parts.length===2){lut.size=Number(parts[1]);continue;}
  if(['DOMAIN_MIN','DOMAIN_MAX'].includes(parts[0])&&parts.length===4){lut[parts[0]==='DOMAIN_MIN'?'min':'max']=parts.slice(1).map(Number) as Triple;continue;}
  if(parts.length!==3||parts.some(v=>!Number.isFinite(Number(v))))throw Error('仅支持标准三维 .cube 数据');lut.values.push(...parts.map(Number));
 }
 validateLut(lut);return lut;
}
function trilinear(l:Lut,v:Triple):Triple{
 const n=l.size,pos=v.map((x,i)=>clamp((x-l.min[i])/(l.max[i]-l.min[i]))*(n-1)),lo=pos.map(Math.floor),t=pos.map((x,i)=>x-lo[i]),out:Triple=[0,0,0];
 for(let k=0;k<8;k++){let index=0,w=1;for(let a=0;a<3;a++){const high=(k>>a)&1;w*=high?t[a]:1-t[a];index+=Math.min(n-1,lo[a]+high)*n**a;}
  for(let a=0;a<3;a++)out[a]+=l.values[3*index+a]*w;}
 return out;
}
export function interpolate(nodes:[number,number][],x:number){let i=1;while(i<nodes.length-1&&x>nodes[i][0])i++;
 const [a,b]=nodes[i-1],[c,d]=nodes[i];return b+(d-b)*clamp((x-a)/(c-a));}
function hsl([r,g,b]:Triple):Triple{const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo,l=(hi+lo)/2;return [d?((hi===r?(g-b)/d:hi===g?(b-r)/d+2:(r-g)/d+4)*60+360)%360:0,d?d/(1-Math.abs(2*l-1)):0,l];}
function srgb(h:number,s:number,l:number):Triple{const a=s*Math.min(l,1-l),f=(n:number)=>{const k=(n+(h+720)/30)%12;return l-a*Math.max(-1,Math.min(k-3,9-k,1));};return [f(0),f(8),f(4)];}
const distance=(a:number,b:number)=>Math.abs((a-b+540)%360-180);
function match([h,s,l]:Triple,r:Range){const feather=Math.max(.0001,r.feather);return clamp(1-Math.max(0,distance(h,r.hue)-r.width)/(180*feather))*clamp(1-Math.max(0,r.sMin-s,s-r.sMax)/feather)*clamp(1-Math.max(0,r.lMin-l,l-r.lMax)/feather);}
const linear=(v:number)=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
const encoded=(v:number)=>v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055;
const Y=([r,g,b]:Triple)=>.2126*r+.7152*g+.0722*b;
function fitLuma(rgb:Triple,y:number):Triple{
 const delta=rgb.map(c=>c-Y(rgb));let scale=1;
 for(const d of delta)if(d>0)scale=Math.min(scale,(1-y)/d);else if(d<0)scale=Math.min(scale,-y/d);
 return delta.map(d=>clamp(y+scale*d)) as Triple;
}
function maskWeight(orig:Triple,x:number,y:number,p:Recipe['protect']){
 const mode=p.maskMode??(p.regionOnly?'rectangle':'range');
 if(mode==='range')return match(hsl(orig),p);
 const b=p.rect,edge=Math.min(x-b.x,b.x+b.w-x,y-b.y,b.y+b.h-y);
 const feather=(p.spatialFeather??0)*Math.min(b.w,b.h)/2;
 const inside=edge<0?0:feather?clamp(edge/feather):1;
 return inside*(mode==='intersection'?match(hsl(orig),p):1);
}
export function protectionMask(src:Uint8ClampedArray,width:number,height:number,r:Recipe){
 validateRecipe(r);const out=new Uint8ClampedArray(src);
 for(let i=0;i<src.length;i+=4){const x=(i/4%width+.5)/width,y=(Math.floor(i/4/width)+.5)/height;
 const w=r.disabled?.includes('protect')?0:r.protect.amount*maskWeight([src[i]/255,src[i+1]/255,src[i+2]/255],x,y,r.protect);
 out[i]=out[i+1]=out[i+2]=Math.round(255*w);}return out;
}
export function grade(src:Uint8ClampedArray,width:number,height:number,r:Recipe){
 validateRecipe(r);r=enabledRecipe(r);const out=new Uint8ClampedArray(src);
 const modern=r.algorithmVersion==='srgb-display-2';
 const wb=[2**(.42*r.temperature+.15*r.tint),2**(-.22*r.tint),2**(-.42*r.temperature+.15*r.tint)];
 const wheelChroma=zones.map(k=>{const w=r.wheels[k],rgb=srgb(w.hue,1,.5),y=Y(rgb);return rgb.map(c=>(c-y)*.38*w.strength) as Triple;});
 const curve=channels.map(k=>Array.from({length:256},(_,i)=>interpolate(r.curves[k],i/255)));
 const hasCurve=channels.some(k=>r.curves[k].some(([x,y])=>x!==y));
 const lookup=(table:number[],x:number)=>{const p=clamp(x)*255,i=Math.floor(p);return table[i]+(table[Math.min(255,i+1)]-table[i])*(p-i);};
 const wheels=zones.map(k=>{const w=r.wheels[k];return srgb(w.hue,1,.5).map(x=>(x-.5)*.52*w.strength+w.lightness) as Triple;});
 const useW=wheels.some(v=>v.some(Boolean)),useH=r.hsl.some(v=>v.some(Boolean)),useS=r.select.shift||r.select.sat||r.select.light;
 if(!useW&&!useH&&!useS&&!(modern&&r.warmth)&&!r.temperature&&!r.tint&&!r.saturation&&!r.vibrance&&(!r.lut||!r.lutStrength)&&channels.every(k=>r.curves[k].every(([x,y])=>x===y)))return out;
 for(let i=0;i<src.length;i+=4){if(!src[i+3])continue;
  const orig:Triple=[src[i]/255,src[i+1]/255,src[i+2]/255];let v:Triple=[clamp(orig[0]+r.temperature*.12+r.tint*.05),clamp(orig[1]-r.tint*.09),clamp(orig[2]-r.temperature*.12+r.tint*.05)];
  if(modern){v=orig;if(r.temperature||r.tint){const l=orig.map(linear) as Triple;v=fitLuma(l.map((c,k)=>c*wb[k]) as Triple,Y(l)).map(encoded) as Triple;}if(r.warmth){const gain=r.warmth*.14*4*Y(v)*(1-Y(v));v=fitLuma([v[0]+gain,v[1],v[2]-gain],Y(v));}}
  const y=.2126*v[0]+.7152*v[1]+.0722*v[2],sat=Math.max(...v)-Math.min(...v),gain=1+r.saturation+r.vibrance*(1-sat);
  v=v.map((x,j)=>{const n=clamp(y+(x-y)*gain);return hasCurve?lookup(curve[j+1],lookup(curve[0],n)):n;}) as Triple;
  if(useH){const [h,s,l]=hsl(v);let a=0,b=0,c=0,sum=0;anchors.forEach((anchor,j)=>{const w=Math.max(0,1-distance(h,anchor)/60);sum+=w;a+=w*r.hsl[j][0];b+=w*r.hsl[j][1];c+=w*r.hsl[j][2];});const influence=modern?clamp((Math.max(...v)-Math.min(...v))/.08):1;v=srgb(h+a/sum*influence,clamp(s+b/sum/100*influence),clamp(l+c/sum/100*influence));}
  if(useW){const lum=clamp(.2126*v[0]+.7152*v[1]+.0722*v[2]-r.balance*.25),power=2.4-r.blend*1.7;
   const w=[(1-lum)**(2*power),(4*lum*(1-lum))**power,lum**(2*power)];const sum=w[0]+w[1]+w[2];if(modern){const lin=v.map(linear) as Triple,base=Y(lin);
    const offset=(j:number)=>wheelChroma[3][j]+w.reduce((n,q,k)=>n+q*wheelChroma[k][j]/sum,0);
    const light=r.wheels.global.lightness+w.reduce((n,q,k)=>n+q*r.wheels[zones[k]].lightness/sum,0);
    v=fitLuma(lin.map((x,j)=>x+offset(j)*4*base*(1-base)) as Triple,clamp(base+light)).map(encoded) as Triple;
   }else v=v.map((x,j)=>clamp(x+wheels[3][j]+w.reduce((n,q,k)=>n+q*wheels[k][j]/sum,0))) as Triple;}
  if(useS){const t=hsl(v),u=match(t,r.select);v=srgb(t[0]+r.select.shift*u,clamp(t[1]+r.select.sat*u),clamp(t[2]+r.select.light*u));}
  if(r.lut&&r.lutStrength){const o=trilinear(r.lut,v);v=v.map((x,j)=>x+(o[j]-x)*r.lutStrength) as Triple;}
  const rect=r.protect.rect,x=((i/4)%width+.5)/width,py=(Math.floor(i/4/width)+.5)/height;
  const protect=r.protect.amount*(modern?(r.protect.amount?maskWeight(orig,x,py,r.protect):0):r.protect.regionOnly?Number(x>=rect.x&&x<rect.x+rect.w&&py>=rect.y&&py<rect.y+rect.h):r.protect.amount?match(hsl(orig),r.protect):0);
  for(let j=0;j<3;j++)out[i+j]=Math.round(clamp(v[j]*(1-protect)+orig[j]*protect)*255);
 }
 return out;
}
export function gradingDescription(recipe:Recipe,mode:'自然语言'|'技术'|'混合'){
 const r=enabledRecipe(recipe),technical=gradingText(r);
 const tone=(v:number)=>bands[anchors.reduce((best,_,i)=>distance(v,anchors[i])<distance(v,anchors[best])?i:best,0)];
 const words:string[]=[];
 if(r.temperature||r.tint)words.push('调整白平衡，'+[r.temperature?(r.temperature>0?'整体偏暖':'整体偏冷'):'',r.tint?(r.tint>0?'倾向洋红':'倾向绿色'):''].filter(Boolean).join('、'));
 if(r.warmth)words.push(r.warmth>0?'中间调带暖意':'中间调偏冷');
 if(r.saturation)words.push(r.saturation>0?'提高整体色彩浓度':'压低整体饱和度');
 if(r.vibrance)words.push(r.vibrance>0?'增强低饱和区域色彩':'淡化低饱和区域色彩');
 zones.forEach((k,i)=>{const w=r.wheels[k],part=['阴影','中间调','高光','全局'][i];
 if(w.strength)words.push(part+(w.strength<.35?'轻微偏':'偏')+tone(w.hue));if(w.lightness)words.push((w.lightness>0?'提亮':'压暗')+part);});
 for(const k of channels)if(r.curves[k].some(([x,y])=>x!==y))words.push(...[.12,.5,.88].flatMap((x,i)=>{const d=interpolate(r.curves[k],x)-x;return Math.abs(d)<.003?[]:[k+'通道'+['暗部','中间调','高光'][i]+(d>0?'抬升':'压低')];}));
 r.hsl.forEach(([h,s,l],i)=>{if(h||s||l)words.push(bands[i]+'色域'+[h?'向'+tone(anchors[i]+h)+'色偏移':'',s?(s>0?'增艳':'褪饱和'):'',l?(l>0?'提亮':'压暗'):''].filter(Boolean).join('、'));});
 if(r.select.shift||r.select.sat||r.select.light)words.push('单独调整'+tone(r.select.hue)+'色范围，'+[r.select.shift?'色相向'+tone(r.select.hue+r.select.shift)+'偏移':'',r.select.sat?(r.select.sat>0?'增艳':'降低饱和度'):'',r.select.light?(r.select.light>0?'提亮':'压暗'):''].filter(Boolean).join('、'));
 if(r.protect.amount)words.push('保留'+({range:'指定肤色色域',rectangle:'框选区域',intersection:'框内指定肤色色域'}[r.protect.maskMode??(r.protect.regionOnly?'rectangle':'range')])+'的原图色彩');
 const natural=words.join('；');return mode==='自然语言'?natural:mode==='技术'?technical:[natural,technical].filter(Boolean).join('\n');
}
export function gradingText(r:Recipe,compact=false){
 r=enabledRecipe(r);
 const lines:string[]=[];if(r.temperature)lines.push(r.temperature>0?'画面相对偏暖':'画面相对偏冷');if(r.warmth)lines.push(r.warmth>0?'中间调加入暖色氛围':'中间调加入冷色氛围');if(r.tint)lines.push(r.tint>0?'相对偏洋红':'相对偏绿');
 if(r.saturation||r.vibrance)lines.push('饱和度调整 '+Math.round(r.saturation*100)+'%，自然饱和度调整 '+Math.round(r.vibrance*100)+'%');
 const names=['阴影','中间调','高光','全局'];zones.forEach((k,i)=>{const w=r.wheels[k];if(w.strength||w.lightness)lines.push(names[i]+'色相 '+w.hue+'°，调色强度 '+Math.round(w.strength*100)+'%，亮度偏移 '+Math.round(w.lightness*100)+'%');});
 channels.forEach(k=>{const nodes=r.curves[k];if(nodes.some(([x,y])=>x!==y)){const words=[.12,.5,.88].map((x,i)=>{const d=interpolate(nodes,x)-x;return Math.abs(d)<.003?'':['暗部','中间调','高光'][i]+(d>0?'抬升':'压低');}).filter(Boolean);lines.push(k+' 曲线 '+(words.join('、')||'局部对比调整'));}});
 r.hsl.forEach((v,i)=>{if(v.some(Boolean))lines.push(bands[i]+'色域 H/S/L 偏移 '+v.join('/'));});
 if(r.select.shift||r.select.sat||r.select.light)lines.push('选择性色彩 '+r.select.hue+'° 范围 ±'+r.select.width+'°，色相/饱和/亮度偏移 '+[r.select.shift,r.select.sat,r.select.light].join('/'));
 if(r.protect.amount)lines.push((r.protect.maskMode==='intersection'?'框内指定肤色色域':r.protect.maskMode==='rectangle'||r.protect.regionOnly?'框选区域':'指定肤色色域')+'保护 '+Math.round(100*r.protect.amount)+'%');
 if(compact)return lines.map(t=>t.replace(/，调色强度 /,' ×').replace(/，亮度偏移 /,' L').replace(/局部对比调整/,'局部对比')).join('；');
 return lines.join('；');
}
