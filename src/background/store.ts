import type {Asset,AssetMeta,CharacterCard,Creation,Job,Template} from '../shared/types';
import {DEFAULT_TEMPLATES,NATURAL_BODY_TEMPLATE,VISUAL_TEMPLATE} from '../shared/defaults';
export const TABLES=['assets','images','cards','templates','jobs','creations','meta'] as const;
type Table=typeof TABLES[number];
type Entities={assets:AssetMeta;images:{id:string;blob:Blob;thumb:Blob};cards:CharacterCard;templates:Template;jobs:Job;creations:Creation;meta:{id:string;value:unknown}};
type ViewTable='assets'|'cards'|'templates'|'creations';
export class Store {
 private db?:Promise<IDBDatabase>;
 private views=new Map<ViewTable,{value:Promise<unknown[]>;timer:ReturnType<typeof setTimeout>}>();
 private epochs=new Map<Table,number>();
 private imageEpoch=0;
 constructor(private name='portrait-studio-v1'){}
 open():Promise<IDBDatabase>{
  if(!this.db) this.db=new Promise((resolve,reject)=>{
   const r=indexedDB.open(this.name,1);
   r.onupgradeneeded=()=>{for(const t of TABLES) if(!r.result.objectStoreNames.contains(t)) r.result.createObjectStore(t,{keyPath:'id'});};
   r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close();this.db=undefined;this.changed(TABLES);};resolve(r.result);};
   r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('资料库升级被其他窗口占用，请关闭旧工作台后重试'));
  });return this.db;
 }
 async all<K extends Table>(table:K):Promise<Entities[K][]> {const db=await this.open();return new Promise((resolve,reject)=>{const r=db.transaction(table).objectStore(table).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
 get imageVersion(){return this.imageEpoch;}
 tableVersion(table:Table){return this.epochs.get(table)??0;}
 /** Coalesce nearby view reads. Authoritative preflight and write paths still call all/get. */
 view<K extends ViewTable>(table:K):Promise<Entities[K][]>{
  const cached=this.views.get(table);
  if(cached)return cached.value as Promise<Entities[K][]>;
  const value=this.all(table);
  const release=()=>{if(this.views.get(table)?.value===value)this.clearView(table);};
  this.views.set(table,{value,timer:setTimeout(release,1000)});
  void value.catch(release);
  return value;
 }
 private clearView(table:ViewTable){
  const view=this.views.get(table);if(view)clearTimeout(view.timer);
  this.views.delete(table);
 }
 private changed(tables:Iterable<Table>){
  for(const table of tables){
   this.epochs.set(table,this.tableVersion(table)+1);
   if(table==='images')this.imageEpoch++;
   if(table==='assets'||table==='cards'||table==='templates'||table==='creations')this.clearView(table);
  }
 }
 async get<K extends Table>(table:K,id:string):Promise<Entities[K]|undefined>{const db=await this.open();return new Promise((resolve,reject)=>{const r=db.transaction(table).objectStore(table).get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
 async getMany<K extends Table>(table:K,ids:Iterable<string>):Promise<Entities[K][]>{
  const keys=[...new Set(ids)].filter(Boolean);
  if(!keys.length)return [];
  const db=await this.open();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(table), source=tx.objectStore(table);
   const rows:Entities[K][]=[];
   for(const id of keys){
    const request=source.get(id);
    request.onsuccess=()=>{if(request.result!==undefined)rows.push(request.result);};
   }
   tx.oncomplete=()=>resolve(rows);
   tx.onabort=()=>reject(tx.error??Error('本地资料暂不可读'));
  });
 }
 async put<K extends Table>(table:K,value:Entities[K]):Promise<void>{await this.write([{table,value}]);}
 async deleteColorRevision(id:string,revision:number){const db=await this.open();return new Promise<void>((resolve,reject)=>{const tx=db.transaction('meta','readwrite'),s=tx.objectStore('meta'),key='colorStudio:v2:asset:'+id,r=s.get(key);r.onsuccess=()=>{if(r.result?.value?.revision!==revision){tx.abort();return;}s.delete(key);};tx.oncomplete=()=>resolve();tx.onabort=()=>reject(Error('资产版本已变更，请刷新后删除'));tx.onerror=()=>reject(tx.error);});}
 async remove(table:Table,id:string):Promise<void>{await this.write([{table,id}]);}
 async mutate<K extends Table>(table:K,id:string,fn:(current:Entities[K]|undefined)=>Entities[K]):Promise<Entities[K]>{const db=await this.open();return new Promise((resolve,reject)=>{const tx=db.transaction(table,'readwrite'),s=tx.objectStore(table);let value:Entities[K];let failure:unknown;const read=s.get(id);read.onsuccess=()=>{try{value=fn(read.result);s.put(value);}catch(e){failure=e;tx.abort();}};tx.oncomplete=()=>{this.changed([table]);resolve(value);};tx.onerror=()=>reject(failure??tx.error);tx.onabort=()=>reject(failure??tx.error);});}
 async write(ops:({table:Table;value?:unknown;id?:string;verifyAll?:(current:any[])=>void;verifyContent?:(current:any)=>Promise<void>;beforeCommit?:()=>void;update?:(current:any)=>unknown})[],awaitAbortEvidence=false):Promise<void>{
  if(!ops.length)return;const db=await this.open();
  return new Promise((resolve,reject)=>{let failure:unknown;const tx=db.transaction([...new Set(ops.map(o=>o.table))],'readwrite');const finalChecks=ops.flatMap(op=>op.beforeCommit?[op.beforeCommit]:[]);let pendingContent=0;
   const changed=new Set<Table>();
   for(const op of ops){const s=tx.objectStore(op.table);
   if(op.verifyContent&&op.id){
    // Keep the writer transaction alive while immutable Blob bytes are hashed. Another writer cannot replace the row between comparison and commit.
    const id=op.id,read=s.get(id);
    read.onsuccess=()=>{
     let checked=false;++pendingContent;
     const hold=()=>{
      if(!checked){const tick=s.count(id);tick.onsuccess=hold;return;}
      if(--pendingContent===0){try{for(const check of finalChecks)check();}catch(e){failure=e;tx.abort();}}
     };
     hold();
     op.verifyContent!(read.result).then(()=>{checked=true;},e=>{checked=true;failure=e;try{tx.abort();}catch{/* already aborted */}});
    };
   }else if(op.verifyAll){const read=s.getAll();read.onsuccess=()=>{try{op.verifyAll!(read.result);}catch(e){failure=e;tx.abort();}};}
   else if(op.update&&op.id){const read=s.get(op.id);read.onsuccess=()=>{try{const value=op.update!(read.result);if(value!==undefined){s.put(value);changed.add(op.table);}}catch(e){failure=e;tx.abort();}};}
   else if(op.value!==undefined){s.put(op.value);changed.add(op.table);}
   else if(op.id){s.delete(op.id);changed.add(op.table);}}
   if(finalChecks.length){const last=tx.objectStore(ops[0].table).count();last.onsuccess=()=>{
    if(!pendingContent){try{for(const check of finalChecks)check();}catch(e){failure=e;tx.abort();}}
   };}
   tx.oncomplete=()=>{this.changed(changed);resolve();};
   // A pending request can report an error before the transaction has its final
   // abort reason. Wait for rollback so callers never receive a null failure.
   tx.onabort=()=>{
    if(failure!=null){reject(failure);return;}
    if(awaitAbortEvidence){reject(new Error('DRAFT_TRANSACTION_ROLLED_BACK'));return;}
    if(tx.error?.name==='QuotaExceededError'){reject(new Error('本地资料库空间不足，请导出备份并清理回收站'));return;}
    reject(tx.error??new Error('资料库事务中断'));
   };
  });
 }
 async saveAsset(asset:Asset):Promise<void>{const {blob,thumb,...meta}=asset;await this.write([{table:'assets',value:meta},{table:'images',value:{id:meta.id,blob,thumb}}]);}
 async asset(id:string):Promise<Asset|undefined>{const [meta,img]=await Promise.all([this.get('assets',id),this.get('images',id)]);return meta&&img?{...meta,...img}:undefined;}
 async seed():Promise<void>{
  if(await this.get('meta','seeded')){
   for(const template of [NATURAL_BODY_TEMPLATE,VISUAL_TEMPLATE]){
    const id=template.id;
    if(!await this.get('templates',id)){
     await this.write([{table:'templates',id,update:current=>current?undefined:structuredClone(template)}]);
    }
   }
   return;
  }
  await this.write([...DEFAULT_TEMPLATES.map(value=>({table:'templates' as const,value:structuredClone(value)})),{table:'meta',value:{id:'seeded',value:true}}]);
 }
 async close(){(await this.db)?.close();this.db=undefined;this.changed(TABLES);}
}
export const store=new Store();
