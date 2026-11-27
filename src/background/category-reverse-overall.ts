import type {ClassifiedOutput} from './category-reverse-runtime';
import {lookDraftId,type LookDraft,type Ledger} from './look-draft';
import type {Store} from './store';

export type OverallRequest =
 | {op:'save-overall';operationId:string;outputId:string;baseResultRevision:number;editedText:string}
 | {op:'preview-apply-overall';outputId:string;resultRevision:number}
 | {op:'apply-overall';outputId:string;resultRevision:number;operationId:string;previewDigest:string}
 | {op:'preview-undo-overall';applyReceiptId:string}
 | {op:'undo-overall';applyReceiptId:string;operationId:string;previewDigest:string};
interface Edited {revision:number;text:string}
interface Applied {receiptId:string;operationId:string;outputId:string;resultRevision:number;before:string;after:string;creationKey:string;epoch:string;revision:number;beforePrompt?:string;beforeSource?:string;undone?:boolean;changed:boolean}
interface Plan {scope:string;expires:number;op:'apply-overall'|'undo-overall';outputId:string;resultRevision:number;applyReceiptId?:string;creationKey:string;epoch:string;revision:number;before:string;after:string}
type OperationResult=Applied|{operationId:string;outputId:string;resultRevision:number;text:string};
const k=(kind:string,id:string)=>'categoryReverse:overall:'+kind+':'+id;
const plans=new Map<string,Plan>();
export class CategoryOverall {
 constructor(private db:Store,private workbench:LookDraft,private output:(id:string)=>Promise<ClassifiedOutput|undefined>){}
 private async get<T>(kind:string,id:string){return (await this.db.get('meta',k(kind,id)))?.value as T|undefined;}
 private async readOutput(id:string){const output=await this.output(id);
  if(!output||output.categoryId!=='overall'||!output.text||!output.grants.includes('localPreview'))throw Error('整体反推结果不可用');
  const source=await this.db.get('assets',output.sourceId);if(!source||source.deletedAt)throw Error('结果来源已失效');
  return output;}
 async edits(id:string){return await this.get<Edited[]>('copies',id)??[];}
 async query(id:string){
  const result=(await this.get<{result:OperationResult}>('operation',id))?.result;if(!result)return null;
  await this.readOutput(result.outputId);return result;
 }
 private authority(o:ClassifiedOutput,scope:'catalogSave'|'parameterAdopt'):Parameters<Store['write']>[0]{
  return [{table:'assets',id:o.sourceId,update:row=>{if(!row||row.deletedAt)throw Error('来源图片已失效');}},
   {table:'meta',id:'category-reverse:grant:'+o.outputId,update:row=>{const g=row?.value;
    if(!g||g.revoked||g.outputId!==o.outputId||g.sourceId!==o.sourceId||g.outputRevision!==o.outputRevision||
      g.sourceRevision!==o.sourceRevision||g.grantRevision!==o.grantRevision||g.expiresAt!==undefined&&g.expiresAt<=Date.now()||
      !g.scopes?.includes('localPreview')||!g.scopes.includes(scope))throw Error('结果权限已变化，请重新预览');}}];
 }
 private marker(id:string,signature:string,result:OperationResult){return {table:'meta' as const,id:k('operation',id),update:(row:unknown)=>{
  if(row)throw Error('原操作已有回执');return {id:k('operation',id),value:{result,signature}};}};}
 async handle(req:OverallRequest,scope:string){
  const writing='operationId' in req,signature=JSON.stringify(req);
  if(writing){if(!req.operationId?.trim())throw Error('缺少操作号');const found=await this.get<{signature:string;result:OperationResult}>('operation',req.operationId);
   if(found){if(found.signature!==signature)throw Error('操作号已用于其他请求');await this.readOutput(found.result.outputId);return found.result;}}
  if(req.op==='save-overall'){
   const o=await this.readOutput(req.outputId);if(!o.grants.includes('catalogSave')||typeof req.editedText!=='string'||!req.editedText.trim()||req.editedText.length>48000)throw Error('当前结果无法保存该副本');
   const copies=await this.edits(o.outputId),revision=copies.length+1;if(req.baseResultRevision!==revision)throw Error('正文版本已变化');
   const result={outputId:o.outputId,resultRevision:revision+1,text:req.editedText,operationId:req.operationId};
   const id=k('copies',o.outputId);
   await this.db.write([{table:'meta',id,update:row=>{const items=(row?.value??[]) as Edited[];if(items.length+1!==revision)throw Error('正文版本已变化');return {id,value:[...items,{revision:result.resultRevision,text:result.text}]};}},
    this.marker(req.operationId,signature,result),...this.authority(o,'catalogSave')]);return result;
  }
  const previous='applyReceiptId' in req?await this.get<Applied>('receipt',req.applyReceiptId):undefined;
  const id='outputId' in req?req.outputId:previous?.outputId;if(!id)throw Error('原采用回执不存在');
  const o=await this.readOutput(id),s=await this.workbench.current();
  if(!s||s.draft.sourceId!==o.sourceId||!o.grants.includes('parameterAdopt'))throw Error('请先打开同来源的权威草稿，再确认正文变更');
  const resultRevision='resultRevision' in req?req.resultRevision:previous!.resultRevision;
  const selected=resultRevision===1?o.text:(await this.edits(id)).find(c=>c.revision===resultRevision)?.text;if(!selected)throw Error('所选正文版本不存在');
  const undo=!!previous,before=s.draft.prompt??'',after=undo?previous!.before:selected;
  if(undo&&(!previous!.changed||previous!.undone||s.creationKey!==previous!.creationKey||s.epoch!==previous!.epoch||(s.promptEditRevision??s.revision)!==previous!.revision||before!==previous!.after))throw Error('采用后正文已变化或已撤销，请保留当前正文');
  if(req.op==='preview-apply-overall'||req.op==='preview-undo-overall'){
   const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
   for(const [key,p] of plans)if(p.expires<Date.now())plans.delete(key);
   plans.set(token,{scope,expires:Date.now()+300000,op:undo?'undo-overall':'apply-overall',outputId:id,resultRevision,applyReceiptId:previous?.receiptId,epoch:s.epoch,creationKey:s.creationKey,revision:s.revision,before,after});
   return {previewDigest:token,before,after,canConfirm:true};
  }
  const plan=plans.get(req.previewDigest);
  if(!plan||plan.expires<Date.now()||plan.scope!==scope||plan.op!==req.op||plan.creationKey!==s.creationKey||plan.epoch!==s.epoch||plan.revision!==s.revision||plan.before!==before||plan.after!==after||plan.outputId!==id||plan.resultRevision!==resultRevision||plan.applyReceiptId!==previous?.receiptId)throw Error('确认已失效，请重新预览');
  const draft:Ledger['draft']={...s.draft,prompt:after,promptSourceId:o.sourceId};
  if(undo){if(previous!.beforePrompt===undefined)delete draft.prompt;if(previous!.beforeSource===undefined)delete draft.promptSourceId;else draft.promptSourceId=previous!.beforeSource;}
  const changed=s.draft.prompt!==draft.prompt||s.draft.promptSourceId!==draft.promptSourceId;
  const receipt:Applied={receiptId:crypto.randomUUID(),operationId:req.operationId,outputId:id,resultRevision,creationKey:s.creationKey,epoch:s.epoch,revision:s.revision+Number(changed),before,after,beforePrompt:s.draft.prompt,beforeSource:s.draft.promptSourceId,changed};
  const guards:Parameters<Store['write']>[0]=[...this.authority(o,'parameterAdopt'),this.marker(req.operationId,signature,receipt),{table:'meta',value:{id:k('receipt',receipt.receiptId),value:receipt}},
   {table:'meta',id:lookDraftId,update:row=>{const current=row?.value as Ledger;if(current?.creationKey!==s.creationKey||current.revision!==s.revision)throw Error('草稿版本已变化');return undefined;}}];
  if(previous)guards.push({table:'meta',id:k('receipt',previous.receiptId),update:row=>{if(!row||row.value.undone)throw Error('原采用已撤销');return {...row,value:{...row.value,undone:true}};}});
  await this.workbench.set({draft},guards,{draft:s.draft});plans.delete(req.previewDigest);return receipt;
 }
}
