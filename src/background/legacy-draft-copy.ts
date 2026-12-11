import {copyableLegacyDraft as copyable} from './draft';
import {sha256} from '../shared/sha256';
import type {WorkbenchDraft} from '../shared/types';
import {lookDraftId,type Ledger,type LookDraft} from './look-draft';
import type {Store} from './store';

// One independent compatibility copy per local profile. No active-draft pointer.
export const legacyCopyKey='p06:legacy-copy:v1';
type Source={authority:'storage'|'ledger';creationKey?:string;draft?:WorkbenchDraft};
type Copy={schema:1;base:Source;baseDigest:string;revision:number;draft:WorkbenchDraft};

function storedCopy(value:unknown):Copy|undefined {
 if(value===undefined)return;
 const copy=value as Copy;
 if(!copy||copy.schema!==1||!copy.base||!copyable(copy.draft)||!Number.isSafeInteger(copy.revision)||copy.revision<1)
  throw Error('已有副本格式无法识别，原件与副本均已保留');
 return copy;
}

// Both the fork and its original base remain readable after the live draft changes.
export function compatibilityDrafts(value:unknown):WorkbenchDraft[]{
 const copy=storedCopy(value);
 return copy?[copy.draft,...(copy.base.draft?[copy.base.draft]:[])]:[];
}

// Unlike JSON.stringify alone, distinguish absent keys from present undefined in IDB.
function encode(value:unknown):unknown {
 if(value===undefined)return ['undefined'];
 if(value===null||typeof value==='string'||typeof value==='boolean')return value;
 if(typeof value==='number'&&Number.isFinite(value))return ['number',Object.is(value,-0)?'-0':String(value)];
 if(Array.isArray(value)&&Object.keys(value).length===value.length&&Object.keys(value).every((key,index)=>key===String(index)))return ['array',value.map(encode)];
 if(value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype){
  const obj=value as Record<string,unknown>;
  return ['object',Object.keys(obj).sort().map(key=>[key,encode(obj[key])])];
 }
 throw Error('原记录包含无法无损复制的数据，仅保留原件');
}
function signature(value:unknown){return JSON.stringify(encode(value));}
function fromLedger(s:Ledger):Source{return {authority:'ledger',creationKey:s.creationKey,draft:s.draft};}
function describe(draft:WorkbenchDraft|undefined){
 return {present:draft!==undefined,source:'unknown' as const,
  hasPrompt:!!draft&&Object.hasOwn(draft,'prompt'),text:typeof draft?.prompt==='string'?draft.prompt:null,
  explicitlyCleared:draft?.promptEdited===true&&draft.prompt==='',hasInputs:!!draft&&Object.hasOwn(draft,'inputs')};
}
export class LegacyDraftCopy {
 constructor(private db:Store,private workbench:LookDraft,private readSingle:()=>Promise<WorkbenchDraft|undefined>){}
 private async source():Promise<Source>{
  const ledger=await this.workbench.current();
  if(ledger)return fromLedger(ledger);
  const draft=await this.readSingle();
  return draft===undefined?{authority:'storage'}:{authority:'storage',draft};
 }
 async inspect(){
  const source=await this.source();
  const copy=storedCopy((await this.db.get('meta',legacyCopyKey))?.value);
  let digest:string|null=null;
  try{digest=await sha256(new TextEncoder().encode(signature(source)));}catch{/* Unsupported records remain readable. */}
  return {authority:source.authority,digest,canCopy:!!digest&&copyable(source.draft)&&(!copy||digest===copy.baseDigest),original:describe(source.draft),base:copy?describe(copy.base.draft):null,
   copy:copy?describe(copy.draft):null,revision:copy?.revision??0,diverged:!!copy&&digest!==copy.baseDigest};
 }
 async save(expectedDigest:unknown,expectedRevision:unknown,text:unknown){
  if(typeof expectedDigest!=='string'||!/^[0-9a-f]{64}$/.test(expectedDigest)||!Number.isSafeInteger(expectedRevision)||
     text!==undefined&&(typeof text!=='string'||text.length>48000))throw Error('副本参数无效或正文超过 48,000 字符');
  const source=await this.source(),draft=source.draft;
  if(!copyable(draft))
   throw Error('旧稿缺失或正文格式不受支持，仅可查看');
  const observed=signature(source);
  const digest=await sha256(new TextEncoder().encode(observed));
  if(digest!==expectedDigest)throw Error('旧稿已变化，请重新查看原件');
  // Chrome storage cannot join this IDB transaction. It is never written here.
  // Capture the inspected version as an independent base; later edits surface as a fork.
  await this.db.write([{table:'meta',id:lookDraftId,update:row=>{
   if(row?source.authority!=='ledger'||signature(fromLedger(row.value))!==observed:source.authority==='ledger')
    throw Error('权威草稿已切换，请重新查看原件');
  }},{table:'meta',id:legacyCopyKey,update:row=>{
   const previous=storedCopy(row?.value);
   if(previous&&previous.baseDigest!==digest)throw Error('旧稿与副本已分叉，保留两个版本');
   if((previous?.revision??0)!==expectedRevision)throw Error('副本已变化，请重新打开');
   const next=structuredClone(previous?.draft??draft);
   if(typeof text==='string'&&next.prompt!==text){
    next.prompt=text;next.promptEdited=true;delete next.promptSourceId;
   }
   const copy:Copy={schema:1,base:previous?.base??source,baseDigest:digest,revision:(previous?.revision??0)+1,draft:next};
   return {id:legacyCopyKey,value:copy};
  }}]).catch((error:unknown)=>{
   if(error==null||error instanceof Error&&(error.name==='AbortError'||error.message==='资料库事务中断'))
    throw Error('副本保存事务已中断，请重新读取旧稿和副本后重试');
   throw error;
  });
  return this.inspect();
 }
}
