// Browser-only fixture, loaded on localhost in a temporary Chromium profile.
import {legacyLook} from '../src/background/look-owners';
import {Store,TABLES} from '../src/background/store';
import {readLookContext} from '../src/background/look-context';
import {createLookAPI} from '../src/background/portrait-look';
import {DEFAULT_PREFS} from '../src/shared/defaults';

export async function run(){
 const db=new Store('look-a-browser'), prefs=structuredClone(DEFAULT_PREFS);
 Object.assign(prefs.quick,{characterId:'A',mode:'prompt',count:1,batch:'variants',ratio:'1:1',preserveFrom:{identity:['人物'],reference:[]}});
 await db.put('cards',{id:'A',name:'浏览器验收角色',createdAt:1,updatedAt:1,versions:[],tags:[],description:'',sourceIds:['ref'],mainSourceId:'ref'});
 await db.saveAsset({id:'ref',name:'合成参考',kind:'source',width:1,height:1,size:1,mime:'image/png',createdAt:1,collection:'',tags:[],favorite:false,blob:new Blob(['a']),thumb:new Blob(['a'])});
 const local={prefs,draft:{prompt:'自然棚拍',inputs:{identity:true,source:false,recipe:true,white:false,decompose:false}}};
 const storage={get:async()=>structuredClone(local)} as unknown as Pick<chrome.storage.StorageArea,'get'>;
 const api=createLookAPI(()=>readLookContext(db,storage));
 const readAll=async()=>JSON.stringify(await Promise.all(TABLES.map(t=>db.all(t))));
 let writeTransactions=0;
 const transaction=IDBDatabase.prototype.transaction;
 IDBDatabase.prototype.transaction=function(...args){
  if(args[1]&&args[1]!=='readonly')writeTransactions++;
  return transaction.apply(this,args);
 };
 const before=await readAll(),o=await api.open(),look=legacyLook(o.context.owners);
 const choice={creationKey:o.creationKey,look,picked:[] as string[],mode:'full' as const};
 const base=await api.inspect(choice);
 const mains=base.differences.filter(r=>r.source==='selection').map(r=>r.id);
 const selected=await api.inspect({...choice,picked:mains});
 local.draft.prompt='保持中性色彩';
 const blocked=await api.inspect({...choice,picked:mains});
 const recovered=await api.inspect({...choice,picked:[mains[0]],mode:'short'});
 const result={engine:navigator.userAgent,bodyStates:[base,selected,blocked,recovered].map(r=>r.bodyState),
  ratios:[base,selected,blocked,recovered].map(r=>r.taskRatio),groupSize:selected.confirmationIds.length,
  fullLength:selected.full.length,shortLength:selected.short.length,selectedReferences:selected.attachments.map(s=>s.asset.id),
  writeTransactions,distinct:selected.full!==selected.short,storesUnchanged:before===await readAll()};
 if(JSON.stringify(result.bodyStates)!=='["current","candidate","fallback","candidate"]'||
    JSON.stringify(result.ratios)!=='["1:1","3:4","1:1","3:4"]'||result.groupSize!==3||!result.distinct||
    result.writeTransactions!==0||!result.storesUnchanged||JSON.stringify(result.selectedReferences)!=='["ref"]')throw Error(JSON.stringify(result));
 return result;
}
