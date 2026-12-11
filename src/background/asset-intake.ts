import type {Asset,AssetMeta} from '../shared/types';
import {makeAsset,sha256} from './images';
import type {Store} from './store';

type Source={sourceUrl?:string;pageUrl?:string;collection?:string};
const sameSource=(asset:AssetMeta|undefined,source:Source):asset is AssetMeta=>
 !!asset&&!asset.deletedAt&&asset.kind==='source'&&
 (asset.sourceUrl??'')===(source.sourceUrl??'')&&(asset.pageUrl??'')===(source.pageUrl??'')&&
 (source.collection===undefined||asset.collection===source.collection);

/** Deduplicate ordinary intake only when the same bytes and recorded local/web source match. */
export async function saveSourceAsset(db:Store,blob:Blob,name:string,source:Source,prepare=makeAsset):Promise<string>{
 const bytes=await sha256(new Uint8Array(await blob.arrayBuffer()));
 const origin=await sha256(new TextEncoder().encode(JSON.stringify([source.sourceUrl??'',source.pageUrl??'',...(source.collection?[source.collection]:[])])));
 const key='source-v2:'+bytes+':'+origin;
 const legacyKey='source-'+bytes;
 const changed=new Error('图片来源记录已更新，请重试');
 let prepared:Asset|undefined;

 for(let attempt=0;attempt<4;attempt++){
  const [entry,legacy]=await Promise.all([db.get('meta',key),db.get('meta',legacyKey)]);
  let existing:AssetMeta|undefined;
  for(const id of new Set([entry?.value,legacy?.value])){
   if(typeof id!=='string')continue;
   const asset=await db.get('assets',id);
   if(sameSource(asset,source)&&await db.get('images',id)){existing=asset;break;}
  }

  const ops:Parameters<Store['write']>[0]=[{table:'meta',id:key,update:current=>{
   if(current?.value!==entry?.value)throw changed;
  }}];
  let result:string;
  if(existing){
   const saved=existing;
   result=saved.id;
   ops.push({table:'assets',id:result,update:current=>{
    if(!sameSource(current,source)||current.createdAt!==saved.createdAt)throw changed;
   }},{table:'images',id:result,update:current=>{
    if(!current)throw changed;
   }});
  }else{
   prepared??=await prepare(blob,name);
   const {blob:original,thumb,...meta}=prepared;
   result=meta.id;
   ops.push({table:'assets',value:{...meta,...source}},{table:'images',value:{id:result,blob:original,thumb}});
  }
  if(entry?.value!==result)ops.push({table:'meta',value:{id:key,value:result}});
  try{
   await db.write(ops);
   return result;
  }catch(error){
   if(error!==changed)throw error;
  }
 }
 throw changed;
}
