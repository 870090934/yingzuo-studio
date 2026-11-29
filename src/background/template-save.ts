import {Store} from './store';
import {templateContentHash} from './p06-recipe-source';
import type {Template} from '../shared/types';
import {validTemplateSaveKey,type TemplateSaveKey,type TemplateSaveReceipt,type TemplateSaveSource} from '../shared/template-save';

const journalId=(id:string)=>'template-save:v1:'+id;

export async function checkTemplateSave(db:Store,key:TemplateSaveKey){
 if(!validTemplateSaveKey(key))throw Error('方案保存原号或内容摘要无效');
 const row=await db.get('meta',journalId(key.operationId));
 if(!row)return null;
 const receipt=row.value as TemplateSaveReceipt;
 if(receipt.digest!==key.digest)throw Error('该保存原号已绑定另一份方案内容');
 return receipt;
}

// The template row, optional parent guard, and receipt commit or roll back together.
export async function writeTemplateSave(db:Store,key:TemplateSaveKey,template:Template,
 writes:Parameters<Store['write']>[0],derivedFrom?:TemplateSaveSource):Promise<TemplateSaveReceipt>{
 const prior=await checkTemplateSave(db,key);
 if(prior)return prior;
 const receipt:TemplateSaveReceipt={...key,stored:{id:template.id,kind:template.kind,version:template.version},...(derivedFrom?{derivedFrom}:{})};
 const guards:Parameters<Store['write']>[0]=[];
 if(derivedFrom){
  guards.push({table:'templates',id:derivedFrom.id,verifyContent:async(row:Template|undefined)=>{
   if(!row||row.deletedAt!==undefined||row.kind!==template.kind||row.kind!==derivedFrom.kind||
      row.version!==derivedFrom.version||await templateContentHash(row)!==derivedFrom.digest)throw Error('另存来源版本已变化，请重新打开原方案');
  }});
 }
 try{
  await db.write([...guards,...writes,{table:'meta',id:journalId(key.operationId),update:row=>{
   if(row)throw Error('保存原号已使用');
   return {id:journalId(key.operationId),value:receipt};
  }}]);
 }catch(error){
  // A concurrent matching commit may have won while this transaction was queued.
  const winner=await checkTemplateSave(db,key);
  if(winner)return winner;
  throw error;
 }
 return receipt;
}
