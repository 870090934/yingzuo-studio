import {sampledColorRole} from '../palette';
export type Triple=[number,number,number];
export type Color={id:string;hex:string;name?:string;sourcePercent?:number;legacyRole?:string;role:string;weight:number;locked:boolean;alpha?:number;original_color?:Record<string,unknown>};
export type Palette={id:string;name:string;version:number;colors:Color[];tags?:string[];source?:Record<string,unknown>};
export const uid=()=>crypto.randomUUID();
export const clamp=(x:number,max=1)=>Math.min(max,Math.max(0,x));
export function normalizeHex(value:string){
 const s=value.trim().replace(/^#/,'');
 if(!/^(?:[\da-f]{3}|[\da-f]{6})$/i.test(s))throw Error('HEX 请输入三位或六位十六进制数');
 return '#'+(s.length===3?s.split('').map(x=>x+x).join(''):s).toUpperCase();
}
export function rgb(hex:string):Triple{return normalizeHex(hex).slice(1).match(/../g)!.map(s=>parseInt(s,16)) as Triple;}
export function toHex(channels:Triple){
 if(channels.some(x=>!Number.isInteger(x)||x<0||x>255))throw Error('RGB 应为 0–255 的整数');
 return '#'+channels.map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
}
export function polar(hex:string,space:'HSV'|'HSL',lastHue=0):Triple{
 const [r,g,b]=rgb(hex).map(x=>x/255),max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,l=(max+min)/2;
 const h=d?((max===r?(g-b)/d:max===g?(b-r)/d+2:(r-g)/d+4)*60+360)%360:lastHue;
 return space==='HSV'?[h,max?d/max*100:0,max*100]:[h,d?100*d/(1-Math.abs(2*l-1)):0,l*100];
}
export function fromPolar([h,s,x]:Triple,space:'HSV'|'HSL'){
 if(![h,s,x].every(Number.isFinite)||h<0||h>360||s<0||s>100||x<0||x>100)throw Error('色相范围 0–360，其他分量范围 0–100');
 s/=100;x/=100;
 const c=(space==='HSV'?x:1-Math.abs(2*x-1))*s,m=x-(space==='HSV'?c:c/2);
 const a=(h%360)/60,b=c*(1-Math.abs(a%2-1));
 const v=[[c,b,0],[b,c,0],[0,c,b],[0,b,c],[b,0,c],[c,0,b]][Math.floor(a)];
 return toHex(v.map(n=>Math.round(clamp(n+m)*255)) as Triple);
}
export function swatch(hex:string):Color{return {id:uid(),hex:normalizeHex(hex),role:'辅助色',weight:1,locked:false};}
export function sampledSwatch(sample:{hex:string;percent:number},rank:number):Color{
 return {...swatch(sample.hex),sourcePercent:sample.percent,role:sampledColorRole(rank,...rgb(sample.hex))};
}
export function palette(colors:Color[],name='新配色'):Palette{return {id:uid(),version:1,name,colors,tags:[]};}
export function readPalette(raw:unknown):Palette{
 const pending:{value:unknown;level:number}[]=[{value:raw,level:0}];let nodes=0;
 while(pending.length){const {value,level}=pending.pop()!;if(++nodes>6000||level>12)throw Error('色板结构过大或过深');if(typeof value==='string'&&(value.length>2048||/^data:/i.test(value)))throw Error('配色字段过长或包含内嵌文件');if(value&&typeof value==='object'){for(const [k,v] of Object.entries(value)){if(['__proto__','constructor','prototype'].includes(k))throw Error('不支持的色板字段');pending.push({value:v,level:level+1});}}}
 const p=structuredClone(raw) as Palette;
 if(!p||typeof p.name!=='string'||!p.name.trim()||typeof p.id!=='string'||!p.id||!Array.isArray(p.colors)||!p.colors.length||p.colors.length>24)throw Error('色板需要编号、名称及 1–24 个颜色');
 p.version??=1;
 if(!Number.isInteger(p.version)||p.version<1||(p.tags!==undefined&&(!Array.isArray(p.tags)||p.tags.some(t=>typeof t!=='string'))))throw Error('版本或标签无效');
 const ids=new Set();
 for(const c of p.colors){
  if(!c||c.sourcePercent!==undefined&&(!Number.isFinite(c.sourcePercent)||c.sourcePercent<0||c.sourcePercent>100)||!c.id||typeof c.id!=='string'||ids.has(c.id)||typeof c.role!=='string'||!Number.isFinite(c.weight)||c.weight<0||typeof c.locked!=='boolean'||(c.name!==undefined&&typeof c.name!=='string')||(c.alpha!==undefined&&(!Number.isFinite(c.alpha)||c.alpha<0||c.alpha>1)))throw Error('色块编号、权重、用途或透明度无效');
  c.hex=normalizeHex(c.hex);ids.add(c.id);
 }
 return p;
}
export function weights(colors:Color[]){const sum=colors.reduce((n,c)=>n+c.weight,0);return sum?colors.map(c=>100*c.weight/sum):null;}
export const harmonies={'邻近色':[0,30,-30],'互补色':[0,180],'分裂互补色':[0,150,210],'三角色':[0,120,240],'四角色':[0,90,180,270],'单色':[0]};
export function harmonize(p:Palette,base:string,type:keyof typeof harmonies,spread:number,lastHue=0,angle=30,count?:number):Palette{
 const [h,s,v]=polar(base,'HSV',lastHue),offsets=type==='邻近色'?[0,angle,-angle]:type==='分裂互补色'?[0,180-angle,180+angle]:harmonies[type],colors=[...p.colors];
 while(colors.length<(count??Math.max(2,offsets.length))){let id='auto-'+colors.length;while(colors.some(c=>c.id===id))id+='-';colors.push({...swatch(base),id});}
 return {...p,colors:colors.map((c,i)=>{if(c.locked)return c;const k=colors.length===1?0:i/(colors.length-1);
 return {...c,hex:fromPolar([(h+offsets[i%offsets.length]+360)%360,clamp(s+(s>55?-1:1)*k*spread,100),clamp(v+(v>50?-1:1)*k*spread,100)],'HSV')};})};
}
export function colorName(hex:string){
 const [h,s,v]=polar(hex,'HSV');
 if(v<12)return '墨黑';if(s<9)return v>93?'近白':v<36?'深灰':'中性灰';
 const tones=['红','橙','黄','黄绿','绿','青绿','青','天蓝','蓝','紫','品红','玫红'];
 return (v<45?'深':s<40?'柔和':v>85?'明亮':'')+tones[Math.round(h/30)%12]+'色';
}