import {draftSignature} from '../shared/draft-comparison';
import {isImageFunction,strictImageOptions,type ImageFunction} from '../shared/function-bindings';
import type {EvolinkOptions} from '../shared/evolink';
import {LookDraft,lookDraftId,type Ledger} from './look-draft';

interface SettingsReceipt {
 operationId:string;functionId:ImageFunction;previous:EvolinkOptions|null;current:EvolinkOptions|null;
 revision:number;undoOf?:string;
}
type Command={operationId:string;expectedRevision:number}&(
 {functionId:unknown;options:unknown;undoOf?:never}|{undoOf:string;functionId?:never;options?:never});
interface Stored {signature:string;receipt:SettingsReceipt}
function key(scope:string,id:string){
 if(typeof id!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(id))throw Error('功能设置操作号无效');
 return 'function-settings:'+scope+':'+id;
}
export async function readSettingsReceipt(workbench:LookDraft,operationId:string){
 const ledger=await workbench.current();
 if(!ledger)return null;
 const row=await workbench.db.get('meta',key(ledger.creationKey,operationId));
 return (row?.value as Stored|undefined)?.receipt??null;
}
export async function changeFunctionSettings(workbench:LookDraft,command:Command){
 const ledger=await workbench.current();
 if(!ledger)throw Error('当前偏好存储不支持带回执的设置事务');
 const {operationId,expectedRevision}=command;
 const id=key(ledger.creationKey,operationId);
 const signature=draftSignature(command)!;
 const existing=await workbench.db.get('meta',id);
 if(existing){
  const saved=existing.value as Stored;
  if(saved.signature!==signature)throw Error('操作号已用于不同的功能设置');
  return saved.receipt;
 }
 const defaults=ledger.prefs.functionDefaults??{revision:0,images:{}};
 if(defaults.revision!==expectedRevision)throw Error('功能绑定已更新，请重新核对');
 let functionId:ImageFunction,current:EvolinkOptions|null;
 if('undoOf' in command){
  const original=await readSettingsReceipt(workbench,command.undoOf!);
  if(!original||original.undoOf||original.revision!==defaults.revision||
    draftSignature(original.current)!==draftSignature(defaults.images[original.functionId]??null))throw Error('原设置已变化，无法撤销');
  functionId=original.functionId;current=original.previous;
 }else{
  if(!isImageFunction(command.functionId))throw Error('未登记的生图功能');
  functionId=command.functionId;current=command.options===null?null:strictImageOptions(command.options);
 }
 const images={...defaults.images};
 const previous=images[functionId]??null;
 if(current)images[functionId]=current;else delete images[functionId];
 const revision=expectedRevision+1;
 const receipt:SettingsReceipt={operationId,functionId,previous,current,revision,...(command.undoOf?{undoOf:command.undoOf}:{})};
 await workbench.set({prefs:{...ledger.prefs,functionDefaults:{revision,images}}},[
  {table:'meta',id:lookDraftId,update:row=>{
   const live=row?.value as Ledger|undefined;
   if(live?.creationKey!==ledger.creationKey||live.revision!==ledger.revision)throw Error('设置版本已变化，请重新核对');
  }},
  {table:'meta',id,update:row=>{if(row)throw Error('操作号已记录，请查询原回执');return {id,value:{signature,receipt}};}}
 ]);
 return receipt;
}
