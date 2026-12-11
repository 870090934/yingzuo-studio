
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import vm from 'node:vm';

// Snapshot public catalogue metadata. Preview origin supplies PoseWear's validated published JSON.
const [checkout]=process.argv.slice(2);
if(!checkout)throw Error('用法：node scripts/import-poseware-catalogue.mjs <PoseWear 源码目录>');
const preview=new URL('http://127.0.0.1:8787/');
const source='https://posewear.pages.dev/';
const assetHost='https://pwimg.0vo.pro/';
const allowedOrigins=new Set([new URL(source).origin,new URL(assetHost).origin,'https://charadb-2fi.pages.dev']);
const scope={window:{}};
vm.runInNewContext(await readFile(join(resolve(checkout),'src/catalog.js'),'utf8'),scope,{timeout:1000});
const {COLLECTIONS,COLS,COL_SWATCH,ITEMK}=scope.window.PoseWearCatalog;

function imageUrl(input,base){
 if(typeof input!=='string'||!input)return;
 const url=new URL(input,base);
 if(!allowedOrigins.has(url.origin)||url.username||url.password)throw Error('未登记的图片来源：'+url.origin);
 return url.href;
}

function keepView(input){
 const thumb=imageUrl(input.t,assetHost);
 const display=imageUrl(input.i??input.m,source);
 if(!thumb||!display)throw Error('缺少素材图地址');
 return {thumb,display};
}

function values(item,id){
 if(id==='ang')return item.angles.map(view=>view.zh).filter(Boolean);
 if(id==='col')return Object.entries(COLS).filter(([,word])=>(' '+(item.kw??'')+' ').includes(' '+word+' ')).map(([label])=>label);
 if(id==='item')return Object.entries(ITEMK).filter(([,word])=>(' '+(item.en??'').replace(/,/g,' ')+' ').includes(' '+word+' ')).map(([label])=>label);
 return item[id]?[item[id]]:[];
}

if(COLLECTIONS.length!==12||new Set(COLLECTIONS.map(row=>row.id)).size!==12)throw Error('素材目录数量不符');
const output=new URL('../src/assets/poseware-catalogue/',import.meta.url);
await mkdir(output,{recursive:true});
for(const collection of COLLECTIONS){
 if(!/^[a-z]+$/.test(collection.id)||!/^[a-z]+\.json$/.test(collection.file))throw Error('素材目录编号无效');
 const response=await fetch(new URL(collection.file,preview),{signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw Error(collection.file+' 无法读取：'+response.status);
 const payload=await response.json();
 const items=Array.isArray(payload)?payload:payload.items;
 if(!items?.length)throw Error(collection.file+' 没有素材');
 const poses=collection.id==='pose'||collection.id==='depth';
 const rows=items.map(item=>({
  id:String(item.id),
  name:item.ti||item.zh||item.no,
  code:item.no??String(item.id),
  ...(item.a?{restricted:true}:{}),
  ...(poses?{paired:collection.id==='pose'||item.pack==='gia-depth'}:{}),
  description:{zh:item.zh,en:item.en,original:item.ja,series:item.lineEn},
  ...(item.w>0&&item.h>0?{size:[item.w,item.h]}:{}),
  facets:Object.fromEntries(collection.filters.map(([id])=>[id,values(item,id)])),
  views:item.angles?.length?item.angles.map(view=>({...keepView(view),label:view.zh,english:view.en})): [keepView(item)],
 }));
 if(rows.some(row=>!row.name)||new Set(rows.map(row=>row.id)).size!==rows.length)throw Error(collection.file+' 缺少名称或编号重复');
 await writeFile(new URL(collection.id+'.json',output),JSON.stringify({source,filters:collection.filters,
  ...(collection.filters.some(([id])=>id==='col')?{swatches:COL_SWATCH}:{}),rows})+'\n');
 console.log(collection.label,rows.length);
}
