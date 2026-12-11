import {categoryIdentity,matchesCategoryIdentity,type CategoryOutputIdentity} from '../shared/category-reverse-actions';
import {draftSignature} from '../shared/draft-comparison';
import type {DraftBinding,DraftChange,DraftReceipt} from '../shared/draft-target';
import {categoryGrantId,permitsBodyTrace,type CategoryOutputGrant,type OverallPurpose,type OverallRight} from './category-reverse-actions';
import {CategoryOperationRejected,type ClassifiedOutput} from './category-reverse-runtime';
import type {DraftTargets} from './draft-targets';
import {digest} from './look-owners';
import type {Store} from './store';

type Writes=Parameters<Store['write']>[0];
type Version={identity:CategoryOutputIdentity;resultRevision:number};
type TargetRequest=Version&{target:DraftBinding;intentId:string;applyReceiptId?:string};
export type OverallRequest=
 | (Version&{op:'read-overall';purpose:'view'|'copy'})
 | (Version&{op:'save-overall';baseResultRevision:number;editedText:string;operationId:string})
 | (TargetRequest&{op:'preview-apply-overall'|'preview-undo-overall'})
 | (TargetRequest&{op:'apply-overall'|'undo-overall';operationId:string;previewDigest:string})
 | {op:'invalidate-overall';intentId:string};
type Copy={revision:number;text:string;parentRevision?:number};
interface Receipt extends Version {operationId:string;receiptId:string;op:'save-overall'|'apply-overall'|'undo-overall';target?:DraftBinding;changed?:boolean;previousReceiptId?:string;parentRevision?:number}
type Stored={signature:string;receipt:Receipt};
type Plan={document:string;intentId:string;id:string;digest:string;selection:string;expires:number};
const key=(kind:string,id:string)=>'categoryReverse:overall:'+kind+':'+id;
function denied():never{throw Error('所选整体正文版本或用途不可用');}
function same(a:unknown,b:unknown){return draftSignature(a)===draftSignature(b);}
function tracePurpose(p:OverallPurpose){return p==='view'?'view':p==='copy'?'copy':'save-with-asset';}

export class CategoryOverall {
 private intents=new Map<string,{n:number;closed:boolean}>();
 private plans=new Map<string,Plan>();
 constructor(private db:Store,private drafts:DraftTargets,private output:(id:string,guards:Writes)=>Promise<ClassifiedOutput|undefined>){}
 private async versions(id:string){return ((await this.db.get('meta',key('copies',id)))?.value??[]) as Copy[];}
 async listVersions(id:string){return (await this.versions(id)).map(({revision})=>({revision}));}

 private async version(req:Version,purpose:OverallPurpose){
  if(!req.identity?.outputId||!Number.isSafeInteger(req.resultRevision)||req.resultRevision<1)denied();
  const guards:Writes=[];
  const o=await this.output(req.identity.outputId,guards);
  if(!o||o.categoryId!=='overall'||o.track!=='text'||!matchesCategoryIdentity(req.identity,o))denied();
  const [rawRow,grantRow,copies]=await Promise.all([this.db.get('meta','categoryReverse:v1:output:'+o.outputId),
   this.db.get('meta',categoryGrantId(o.outputId)),this.versions(o.outputId)]);
  const raw=rawRow?.value as ClassifiedOutput|undefined, grant=grantRow?.value as CategoryOutputGrant|undefined;
  if(!raw||!grant||grant.revoked||grant.grantRevision!==o.grantRevision||!matchesCategoryIdentity(req.identity,raw))denied();
  // Bind the exact authorization used below, including a same-revision change between the two reads.
  guards.push({table:'meta',id:categoryGrantId(o.outputId),update:r=>{if(!same(r?.value,grant))denied();},
   beforeCommit:()=>{if(grant.expiresAt!==undefined&&grant.expiresAt<=Date.now())denied();}});
  guards.push({table:'meta',id:'categoryReverse:v1:output:'+o.outputId,update:r=>{if(!same(r?.value,raw))denied();}});
  const copy=copies.find(v=>v.revision===req.resultRevision);
  const text=req.resultRevision===1?raw.text:copy?.text;
  if(typeof text!=='string'||!text.trim())denied();
  const hash=await digest(text);
  const right=grant.overallRights?.find(r=>r.resultRevision===req.resultRevision);
  const legacy=grant.overallRights===undefined&&!raw.overallVersioned&&!copy?.parentRevision;
  if(!(legacy&&purpose==='view')&&(!right||!raw.recipe||right.recipeId!==raw.recipe.id||right.recipeRevision!==raw.recipe.revision||
    !matchesCategoryIdentity(right.identity,raw)||right.digest!==hash||!right.purposes.includes(purpose)))denied();
  // The adoption diff exposes the selected text. It needs viewing permission as well as permission to write the target.
  if(purpose==='adopt'&&(!right?.purposes.includes('view')||!permitsBodyTrace({...raw,text},grant,'view')))denied();
  if(purpose==='adopt'&&!o.grants.includes('parameterAdopt')||purpose==='save-copy'&&!o.grants.includes('catalogSave'))denied();
  if(!permitsBodyTrace({...raw,text},grant,tracePurpose(purpose)))denied();
  if(copy)guards.push({table:'meta',id:key('copies',o.outputId),update:r=>{
   if(!same((r?.value as Copy[]|undefined)?.find(c=>c.revision===copy.revision),copy))denied();
  }});
  return {raw,grant,guards,text,right,copies};
 }
 private intent(document:string,id:string,close=false){
  if(!/^\d{1,16}$/.test(id)||!Number.isSafeInteger(Number(id)))throw Error('缺少面板选择');
  const n=Number(id),old=this.intents.get(document);
  if(old&&old.n>n){if(close)return ()=>{};throw Error('所选结果已变化');}
  if(!old||old.n!==n||close){
   this.intents.set(document,{n,closed:close});
   for(const [k,p] of this.plans)if(p.document===document){this.drafts.cancelPreview(document,p.id);this.plans.delete(k);}
  }
  return ()=>{const live=this.intents.get(document);if(live?.n!==n||live.closed)throw Error('所选结果已变化');};
 }
 private storeReceipt(receipt:Receipt,signature:string):Writes[number]{
  const id=key('operation',receipt.operationId);
  return {table:'meta',id,update:r=>{if(r)throw Error('操作号已使用');return {id,value:{signature,receipt}};}};
 }
 async query(id:string,req?:Partial<Version>&{target?:DraftBinding;sourceAssetId?:string},document?:string){
  const visit=document?this.drafts.capture(document):undefined;
  const record=(await this.db.get('meta',key('operation',id)))?.value as Stored|undefined;
  const saved=record?.receipt;
  if(!saved||!req?.identity||req.sourceAssetId!==undefined&&req.sourceAssetId!==saved.identity.sourceId||!matchesCategoryIdentity(req.identity,saved.identity)||req.resultRevision!==saved.resultRevision)return null;
  if(saved.target){
   if(!req.target||!document||!same(saved.target.scope,req.target.scope)||saved.target.draftId!==req.target.draftId)return null;
   await this.drafts.inspectSelected(req.target,document,visit);
  }
  const {guards}=await this.version(saved,'view');await this.db.write(guards);if(saved.target)visit?.();return saved;
 }
 async handle(req:OverallRequest,document:string,visit=this.drafts.capture(document)){
  if(req.op==='invalidate-overall'){this.intent(document,req.intentId,true);return {invalidated:true};}
  let check=()=>{};
  if(req.op==='read-overall'){
   if(req.purpose!=='view'&&req.purpose!=='copy')denied();
   const {text,guards}=await this.version(req,req.purpose);await this.db.write(guards);return {text};
  }
  const signature=draftSignature(req)!;
  try{
   if('operationId' in req){
    if(typeof req.operationId!=='string'||!req.operationId.trim()||req.operationId.length>100)denied();
    const old=(await this.db.get('meta',key('operation',req.operationId)))?.value as Stored|undefined;
    if(old){if(old.signature!==signature)throw Error('操作号已用于其他请求');
     const receipt=await this.query(req.operationId,{...req,resultRevision:old.receipt.resultRevision},document);
     if(!receipt)denied();return receipt;}
   }
   if('intentId' in req){check=this.intent(document,req.intentId);check();visit();}
   if(req.op==='save-overall'){
    const {raw,grant,guards,right,copies}=await this.version(req,'save-copy');
    const tail=Math.max(1,...copies.map(c=>c.revision));
    if(req.baseResultRevision!==tail||typeof req.editedText!=='string'||!req.editedText.trim()||req.editedText.length>48000)throw Error('副本版本或正文已变化');
    if(!right||!permitsBodyTrace({...raw,text:req.editedText},grant,'save-with-asset'))denied();
    const resultRevision=tail+1,identity=categoryIdentity(raw);
    const copy={revision:resultRevision,text:req.editedText,parentRevision:req.resultRevision};
    // Editing creates a local version. Clipboard disclosure always needs a separate grant for its new digest.
    const purposes:OverallPurpose[]=['view','save-copy'];
    if(grant.scopes.includes('parameterAdopt')&&right.purposes.includes('adopt'))purposes.push('adopt');
    const issued:OverallRight={identity,resultRevision,recipeId:right.recipeId,recipeRevision:right.recipeRevision,digest:await digest(copy.text),purposes};
    const receipt:Receipt={op:req.op,operationId:req.operationId,receiptId:req.operationId,identity,resultRevision,parentRevision:req.resultRevision};
    const id=key('copies',raw.outputId),g=categoryGrantId(raw.outputId);
    await this.db.write([...guards,{table:'meta',id,update:r=>{if(!same(r?.value??[],copies))throw Error('副本版本已变化');return {id,value:[...copies,copy]};}},
     {table:'meta',id:g,update:r=>{if(!same(r?.value,grant))denied();return {id:g,value:{...grant,overallRights:[...grant.overallRights!,issued]}};}},
     this.storeReceipt(receipt,signature)]);
    return receipt;
   }
   const undo=req.op.includes('undo'),target=req.target;
   if(!target)throw Error('请选择实际目标草稿');
   const {raw,guards,text,right,grant}=await this.version(req,'adopt');
   const view=await this.drafts.inspectSelected(target,document,visit);check();
   if(view.sourceId!==raw.sourceId||view.draftRevision!==target.draftRevision)throw Error('目标草稿或来源已变化');
   if(view.locked||view.lockedInheritor||view.editor?.paragraphs.some(p=>p.locked))throw Error('LOCKED');
   const owner=raw.outputId+'@'+req.resultRevision;
   const original=undo?((await this.db.get('meta',key('operation',req.applyReceiptId??'')))?.value as Stored|undefined)?.receipt:undefined;
   if(undo&&(!original||original.op!=='apply-overall'||!same(original.identity,req.identity)||original.resultRevision!==req.resultRevision||
    original.target?.draftId!==target.draftId||!same(original.target.scope,target.scope)||original.target.draftRevision!==target.draftRevision))throw Error('无法撤销，采用后目标已变化');
   const selection=draftSignature({owner,identity:req.identity,target,undo,original:req.applyReceiptId,recipe:raw.recipe,right,grantRevision:grant.grantRevision})!;
   if(req.op==='preview-apply-overall'||req.op==='preview-undo-overall'){
    // Append a separate paragraph to preserve existing manual and sourced text. An opaque full text retains every original character.
    if(!undo&&view.editor?.clearIntent)throw Error('草稿已明确清空，请先在草稿中恢复');
    const change:DraftChange=original?{kind:'undo',originalOperationId:original.operationId}:
     view.text&&view.editor?.mode!=='fullText'?{kind:'paragraph',intent:{action:'insert',text}}:
     {kind:'text',text:view.text?view.text+'\n\n'+text:text};
    const preview=await this.drafts.preview(target,change,document,visit,undefined,owner);
    await this.db.write(guards);check();visit();
    const token=crypto.randomUUID();this.plans.set(token,{document,intentId:req.intentId,id:preview.previewId,digest:preview.previewDigest,selection,expires:Date.now()+300000});
    return {target,before:preview.before,after:preview.after,previewDigest:token,canConfirm:true};
   }
   if(!('previewDigest' in req))denied();
   const plan=this.plans.get(req.previewDigest);
   if(!plan||plan.document!==document||plan.intentId!==req.intentId||plan.selection!==selection||plan.expires<=Date.now())throw Error('确认已失效，请重新预览');
   const receiptFor=(r:DraftReceipt):Receipt=>({op:undo?'undo-overall':'apply-overall',operationId:r.operationId,receiptId:r.operationId,
    identity:categoryIdentity(raw),resultRevision:req.resultRevision,target:{...target,draftRevision:r.draftRevision},changed:r.changed,...(original?{previousReceiptId:original.receiptId}:{})});
   const result=await this.drafts.confirm(target,plan.id,plan.digest,req.operationId,document,()=>{visit();check();},{
    owner,writes:r=>[...guards,this.storeReceipt(receiptFor(r),signature)]
   });
   this.plans.delete(req.previewDigest);return receiptFor(result);
  }catch(error){
   if('operationId' in req){
    const stored=(await this.db.get('meta',key('operation',req.operationId)))?.value as Stored|undefined;
    if(!stored)throw new CategoryOperationRejected(error instanceof Error?error.message:'整体操作未提交');
    if(stored.signature===signature){
     const r=await this.query(req.operationId,{...req,resultRevision:stored.receipt.resultRevision},document);
     if(r)return r;
    }
   }
   throw error;
  }
 }
}
