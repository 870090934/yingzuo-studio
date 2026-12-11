import {matchesAdoption,type AdoptedPalette} from '../shared/color/photographic';
import {type Store} from './store';
import {migrateAsset,prefix,legacyPrefix,validateAsset,encodeAsset,decodeAsset,type StudioAsset} from '../shared/color/assets';
import type {PaletteColor} from '../shared/palette';

export async function migrateFavorites(db:Store,favorites:PaletteColor[][]){
 const originals:Record<string,PaletteColor[]>={};const ops:Parameters<Store['write']>[0]=[];
 for(const colors of favorites){
  const asset=await migrateAsset(colors),id=prefix+asset.id,marker=legacyPrefix+asset.id;
  if(await db.get('meta',marker))continue;
  originals[asset.id]=structuredClone(colors);
  ops.push({table:'meta',id:marker,update:old=>old??{id:marker,value:{original:structuredClone(colors),at:Date.now()}}},{table:'meta',id,update:old=>old??{id,value:encodeAsset(asset)}});
 }
 if(ops.length){
  const key='colorStudio:v2:before-migration';await db.mutate('meta',key,old=>({id:key,value:{...originals,...(old?.value as Record<string,PaletteColor[]>??{})}}));
  await db.write(ops);
 }
}
export async function listColors(db:Store){return (await db.all('meta')).filter(r=>r.id.startsWith(prefix)).map(r=>decodeAsset(r.value));}
export async function saveColor(db:Store,asset:StudioAsset){
 validateAsset(asset);const id=prefix+asset.id;
 return decodeAsset((await db.mutate('meta',id,row=>{const old=row?.value as StudioAsset|undefined;
  if((old?.revision??0)!==asset.revision)throw Error('资产已被其他窗口更新，请重新载入或另存副本');
  return {id,value:encodeAsset({...asset,createdAt:old?.createdAt??Date.now(),updatedAt:Date.now(),revision:asset.revision+1})};
 })).value);
}

function matchesRow(row:{value:unknown}|undefined,a:AdoptedPalette){
 return matchesAdoption(row?decodeAsset(row.value):undefined,a);
}
export async function hasLocalAdoption(db:Store,a:AdoptedPalette){
 return matchesRow(await db.get('meta',prefix+a.assetId),a);
}
function assertLocalAdoption(row:{value:unknown}|undefined,a:AdoptedPalette){
 if(!matchesRow(row,a))throw Error('本机色库没有匹配的采用版本，请从摄影色彩配置器重新确认色板');
}

// Store.write runs this read check in the same transaction as the dependent writes.
export function adoptionGuard(a:AdoptedPalette){
 return {table:'meta' as const,id:prefix+a.assetId,update:(row:{value:unknown}|undefined)=>{assertLocalAdoption(row,a);}};
}
export async function requireLocalAdoption(db:Store,a?:AdoptedPalette){
 if(a)assertLocalAdoption(await db.get('meta',prefix+a.assetId),a);
}
