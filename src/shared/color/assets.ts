import {palette,readPalette,swatch,type Palette} from './color';
import {validateRecipe,validateLut,type Lut,type Recipe} from './grading';
import {validatePalette,type PaletteColor} from '../palette';
export const legacyPrefix='colorStudio:v2:legacy:';
export const prefix='colorStudio:v2:asset:';
export type StudioAsset={id:string;schemaVersion:2;revision:number;createdAt:number;updatedAt:number;name:string;tags:string[];favorite:boolean;sourceId?:string;data:{kind:'palette';palette:Palette}|{kind:'recipe';recipe:Recipe}|{kind:'lut';lut:Lut}};
export function validateAsset(a:StudioAsset){
 if(!a||a.schemaVersion!==2||!/^[a-zA-Z0-9_-]{1,120}$/.test(a.id)||!Number.isSafeInteger(a.revision)||a.revision<0||!Number.isFinite(a.createdAt)||!Number.isFinite(a.updatedAt)||typeof a.name!=='string'||!a.name.trim()||a.name.length>200||typeof a.favorite!=='boolean'||!Array.isArray(a.tags)||a.tags.length>40||a.tags.some(t=>typeof t!=='string'||t.length>120)||a.sourceId!==undefined&&typeof a.sourceId!=='string')throw Error('色彩资产格式无效');
 if(a.data?.kind==='palette'){if(!readPalette(a.data.palette).colors.some(c=>c.weight>0))throw Error('全部设计权重为零');}else if(a.data?.kind==='recipe')validateRecipe(a.data.recipe);else if(a.data?.kind==='lut')validateLut(a.data.lut);else throw Error('未知资产类型');
 return a;
}
export function makeAsset(name:string,data:StudioAsset['data'],tags:string[]=[],sourceId?:string):StudioAsset{const now=Date.now();return {id:crypto.randomUUID(),createdAt:now,updatedAt:now,schemaVersion:2,revision:0,name,tags,favorite:false,data:structuredClone(data),sourceId};}
export async function migrateAsset(colors:PaletteColor[]){
 if(!validatePalette(colors))throw Error('旧收藏色卡无效');
 const key=JSON.stringify(colors.map(c=>[c.hex.toUpperCase(),c.percent,c.role]));
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))),x=>x.toString(16).padStart(2,'0')).join('');
 const name='样片收藏 · '+colors[0].hex;const p=palette(colors.map((c,i)=>({...swatch(c.hex),id:'C'+(i+1),role:'',legacyRole:c.role,sourcePercent:c.percent})),name);
 p.id='legacy-'+hash;const asset=makeAsset(name,{kind:'palette',palette:p},['旧版收藏']);asset.id=p.id;asset.favorite=true;return asset;
}
export function designJSON(p:Palette){
 return {id:p.id,name:p.name,schemaVersion:2,revision:p.version,tags:p.tags,source:p.source,colors:p.colors.map(({hex,weight,alpha,original_color,...rest})=>({...rest,value:{hex,alpha,colorSpace:'srgb',original:original_color},designWeight:weight}))};
}
export function encodeAsset(a:StudioAsset){
 return a.data.kind==='palette'?{...a,data:{kind:'palette' as const,palette:designJSON(a.data.palette)}}:a;
}
export function decodeAsset(value:unknown):StudioAsset{
 const a=value as StudioAsset;
 if(a?.data?.kind==='palette'){
  const raw=a.data.palette as unknown as ReturnType<typeof designJSON>;
  if(raw.schemaVersion!==undefined)return validateAsset({...a,data:{kind:'palette',palette:fromDesign(raw)}});
 }
 return validateAsset(a);
}
export function fromDesign(p:ReturnType<typeof designJSON>){
 if(p.schemaVersion!==2)throw Error('未知配色版本');if(p.colors.some(c=>c.value?.colorSpace&&c.value.colorSpace!=='srgb'))throw Error('不支持此色彩空间，需先转换至 sRGB');return readPalette({...p,version:Math.max(1,p.revision??1),colors:p.colors.map(({value,designWeight,...rest})=>({...rest,hex:value.hex,weight:designWeight??1,alpha:value.alpha,original_color:value.original,locked:rest.locked??false,role:rest.role??''}))});
}
