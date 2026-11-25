import {fromDesign} from './assets';
import {fromPolar,normalizeHex,palette,readPalette,swatch,toHex,type Palette,type Triple} from './color';
export type ImportResult={palettes:Palette[];errors:string[]};
export function parseColor(text:string){
 if(/^#?[\da-f]{3}(?:[\da-f]{3})?$/i.test(text.trim()))return normalizeHex(text);
 const match=/^(rgb|hsl)\(([^()]*)\)$/i.exec(text.trim());
 if(!match)throw Error('无法识别颜色');
 const parts=match[2].trim().split(/\s*,\s*|\s+/);
 if(parts.length!==3||parts.some(x=>!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:%|deg)?$/.test(x)))throw Error('颜色分量无效');
 if(match[1].toLowerCase()==='hsl'){
  if(parts[0].endsWith('%')||!parts.slice(1).every(x=>x.endsWith('%')))throw Error('HSL 饱和度与亮度需要百分号');
  return fromPolar(parts.map(parseFloat) as Triple,'HSL');
 }
 if(parts.some(x=>x.endsWith('deg')||x.endsWith('%')&&(parseFloat(x)<0||parseFloat(x)>100)))throw Error('RGB 分量超出范围');
 return toHex(parts.map(x=>x.endsWith('%')?Math.round(parseFloat(x)*255/100):Number(x)) as Triple);
}
export function parseImport(raw:string):ImportResult{
 const text=raw.trim(),errors:string[]=[],found:Palette[]=[];
 if(!text||text.length>2_000_000)return {palettes:[],errors:['请输入配色内容，最多 2 MB']};
 if(/^[{\[]/.test(text)){
  try{const value=JSON.parse(text);const list=Array.isArray(value)?value:Array.isArray(value.palettes)?value.palettes:[value];
   if(list.length&&list.every((s:unknown)=>typeof s==='string'))return parseImport(list.join('\n'));
   for(const [i,item] of list.entries())try{found.push(item.schemaVersion!==undefined?fromDesign(item):readPalette(item));}catch(e){errors.push('配色 '+(i+1)+'：'+(e as Error).message);}
   return {palettes:found,errors:found.length||errors.length?errors:['没有色板']};
  }catch(e){if(!text.includes(':')||!text.includes(';'))return {palettes:[],errors:['JSON 格式无效']};}
 }
 const colors=[];
 const lines=text.replace(/\/\*[\s\S]*?\*\//g,'').replace(/[^{};]*\{/g,'\n').replace(/[};]/g,'\n').split(/\r?\n/);
 for(const rawLine of lines){
  let line=rawLine.trim();if(!line)continue;
  if(/^https?:\/\//i.test(line)){
   try{const u=new URL(line);
    if(!['coolors.co','www.coolors.co'].includes(u.hostname))throw Error();
    line=u.pathname.replace(/\/$/,'').split('/').at(-1)!.split('-').map(x=>'#'+x).join(' ');
   }catch{errors.push('不支持的配色链接：'+line.slice(0,120));continue;}
  }else line=line.replace(/^(?:--)?[\w-]+\s*:\s*/,'');
  if(/^(?:name,)?(?:hex|color)(?:,|$)/i.test(line))continue;
  for(const token of line.match(/(?:rgb|hsl)\([^)]*\)|[^,\s]+/gi)??[]){
   try{colors.push(swatch(parseColor(token.replace(/^"|"$/g,''))));}catch{errors.push(token.slice(0,120));}
  }
 }
 if(colors.length>24)return {palettes:[],errors:[...errors,'每个色板最多 24 色，请拆分导入']};
 return {palettes:colors.length?[palette(colors,'导入配色')]:[],errors:colors.length||errors.length?errors:['未找到颜色']};
}
