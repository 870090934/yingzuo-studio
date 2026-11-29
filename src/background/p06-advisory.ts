import type {Capability,Discussion} from '../shared/global-agent';
import {draftSignature} from '../shared/draft-comparison';
import type {DraftBinding,DraftChange,DraftView} from '../shared/draft-target';
import type {DraftParagraph} from '../shared/draft-paragraphs';
import {draftToolNames,validAdviceRequest,type AdviceChange,type AdviceDelta,type AdviceSource} from '../shared/p06-advisory';
import {getDirectorDraftGuidance} from '../shared/global-agent-professional/professional-contract';
import type {DraftAuthority,DraftTargets} from './draft-targets';

type Grant={ready:boolean;authority:DraftAuthority;target:DraftBinding;visit:()=>void;paragraphs:Set<string>;body:boolean;edit:boolean;
 proposal?:{binding:DraftBinding;changes:AdviceChange[]}};
const same=(a:unknown,b:unknown)=>draftSignature(a)===draftSignature(b);
const binding=(v:DraftBinding):DraftBinding=>({draftId:v.draftId,draftRevision:v.draftRevision,scope:v.scope});
const targetMatches=(a:DraftBinding,b:DraftBinding)=>a.draftId===b.draftId&&same(a.scope,b.scope);
function denied():never{throw Error('DENIED');}
function wireSource(p:DraftParagraph):AdviceSource{
 const s=p.source;
 if(!('objectId' in s))return {kind:s.kind};
 return {kind:s.kind,owner:s.kind==='professional'?s.contributionKey:s.kind,objectId:s.objectId,version:s.version,contributionKey:s.contributionKey};
}
function outline(p:DraftParagraph){
 return {paragraphId:p.paragraphId,paragraphRevision:p.paragraphRevision,source:wireSource(p),
  layer:p.manuallyEdited?'manual':p.source.kind==='unknown'?'unknown':p.source.kind==='reverse'?'original':'generated',
  syncLock:p.locked,included:p.participates&&p.state!=='removed'};
}
function delta(view:DraftView,g:Grant,c:AdviceChange,index:number):AdviceDelta{
 const result:AdviceDelta={changeId:'change-'+(index+1),change:c,selectable:false};
 const blocked=(reason:string)=>({...result,reason});
 if(c.kind==='advisory'||c.kind==='ownerValue')return blocked('UNMAPPED');
 if(!g.edit||!g.body)return blocked('PREVIEW_ONLY');
 const editor=view.editor;
 if(!editor||!editor.participates||editor.clearIntent||view.locked||view.lockedInheritor||editor.mode==='fullText')return blocked('LOCKED');
 if(c.kind==='freeText'){
  if(c.source.kind!=='manual'||editor.paragraphs.length||!c.text.trim())return blocked('PREVIEW_ONLY');
  result.previousValue='';
 }else{
  const p=editor.paragraphs.find(p=>p.paragraphId===c.paragraphId&&g.paragraphs.has(p.paragraphId));
  if(!p)return blocked('UNAVAILABLE');
  if(!same(wireSource(p),c.source)||p.paragraphRevision!==c.expectedParagraphRevision)return blocked('STALE_SOURCE');
  if(p.locked||p.manuallyEdited||p.state!=='active'||!p.participates)return blocked('LOCKED');
  if(p.sourcePresent===false)return blocked('STALE_SOURCE');
  // A mapped library field has its own writer. A text edit cannot claim its option or change its send mask.
  if(p.source.kind==='professional'||p.source.kind==='recipe')return blocked('UNMAPPED');
  result.previousValue=p.currentText;
 }
 result.nextValue=c.text;result.selectable=true;
 if(view.scope.kind==='seriesGlobal')result.affectedShotIds=view.inheritingShots??[];
 if(view.scope.kind==='seriesShot')result.affectedShotIds=[view.scope.shotId];
 return result;
}
export class DraftAdvisory {
 private grants=new Map<string,Grant>();
 constructor(private targets:DraftTargets){}
 revoke(document:string,sessionId?:string){
  if(sessionId===undefined||this.grants.get(document)?.authority.sessionId===sessionId)this.grants.delete(document);
 }
 async grant(document:string,authority:DraftAuthority,target:DraftBinding,ids:string[],body:boolean,edit:boolean,visit=this.targets.capture(document)){
  this.revoke(document);
  if(!Array.isArray(ids)||ids.length>200||typeof body!=='boolean'||typeof edit!=='boolean'||edit&&!body)denied();
  const grant:Grant={ready:false,authority:{...authority,grantId:crypto.randomUUID()},target:binding(target),visit,paragraphs:new Set(ids),body,edit};
  this.grants.set(document,grant);
  try{
   const view=await this.inspect(document,grant,target);
   if(view.draftRevision!==target.draftRevision||ids.some(id=>!view.editor?.paragraphs.some(p=>p.paragraphId===id)))denied();
   grant.ready=true;return getDirectorDraftGuidance(this.ops(grant));
  }catch(error){if(this.grants.get(document)===grant)this.grants.delete(document);throw error;}
 }
 private ops(g:Grant){return g.edit?draftToolNames:['p06.readDraft'];}
 private live(document:string,g:Grant){
  g.visit();g.authority.check();if(this.grants.get(document)!==g)denied();
 }
 private async inspect(document:string,g:Grant,t:DraftBinding){
  if(!targetMatches(g.target,t))denied();this.live(document,g);
  const view=await this.targets.inspectSelected(t,document,g.visit);
  await g.authority.verify();await this.targets.verifyRevision(t,g.target.draftRevision);this.live(document,g);
  if(view.draftRevision!==g.target.draftRevision)throw Error('STALE_DRAFT');return view;
 }
 suggestionAccess(document:string,sessionId:string){
  const grant=this.grants.get(document);
  if(!grant?.ready||!grant.body||!grant.edit||grant.authority.sessionId!==sessionId)return;
  return ()=>this.live(document,grant);
 }
 async suggestionTarget(document:string,sessionId:string){
  const grant=this.grants.get(document);
  if(!grant?.ready||!grant.body||!grant.edit||sessionId!==grant.authority.sessionId)return;
  const target=binding(grant.target);
  const result=await this.tool(document,sessionId,{op:'p06.readDraft',...target,view:'outline'});
  if(!('projection' in result)||!result.projection?.paragraphs)return;
  return {binding:target,paragraphs:result.projection.paragraphs};
 }
 async capabilities(document:string,sessionId:string):Promise<Capability[]>{
  const g=this.grants.get(document);
  if(!g?.ready||sessionId!==g.authority.sessionId)return [];
  let ops:readonly string[]=this.ops(g);
  try{
   const revision=await this.targets.selectedRevision(g.target,document,g.visit);
   await g.authority.verify();this.live(document,g);
   if(revision!==g.target.draftRevision)ops=g.edit?['p06.checkOperation']:[];
  }catch{return [];}
  return getDirectorDraftGuidance(ops).tools.map(t=>({
   capabilityId:t.op,owner:'P06',domain:'draft',description:t.description,operations:[t.op],
   inputSchema:['draftId','draftRevision','scope'],outputSchema:'p06.toolResult',scopeRequirements:'session and explicitly authorized draft projection',
   revisionBindings:'grant / draft / paragraph',sideEffects:'none',authorizationLevel:'scoped',availability:'available',
   adapterVersion:'g1.1',errorCodes:['UNAVAILABLE','STALE_DRAFT','UNKNOWN'],testEvidence:'p06-s4'
  }));
 }
 async discuss(document:string,sessionId:string,question:string):Promise<Discussion['draftAdvice']>{
  const g=this.grants.get(document);
  if(!g?.ready||sessionId!==g.authority.sessionId)return;
  const t=binding(g.target);
  const result=await this.tool(document,sessionId,{op:'p06.readDraft',...t,view:'outline'});
  if(!('projection' in result)||!('paragraphs' in result.projection))return {summary:'本稿授权已失效，请重新核对草稿。',changes:[]};
  const rows=result.projection.paragraphs??[];
  const row=rows.find(p=>p.included&&!p.syncLock&&p.layer!=='manual')??rows[0];
  let visible:string|undefined;
  if(row&&g.body){
   const detail=await this.tool(document,sessionId,{op:'p06.readDraft',...t,view:'paragraph',paragraphId:row.paragraphId});
   if(!('projection' in detail)||!detail.projection.paragraph)return {summary:'当前正文不可读取。',changes:[]};
   visible=detail.projection.paragraph.text;
  }
  const basis=row?'当前获准段 '+row.paragraphId+'，修订 '+row.paragraphRevision+
   (row.syncLock?'，同步已锁定':'')+(row.included?'，参与正文。':'，已排除。'):'当前授权未选段落。';
  let changes:AdviceChange[]=[];
  const note=/构图|主体|背景/.test(question)?'主体与背景保留清楚的层次。':/色彩|肤色/.test(question)?'保留自然肤色，统一画面色温。':'让主光方向与现场光源一致。';
  if(g.edit&&/建议|调整|改善|改写|拟|优化/.test(question)){
   if(row&&visible!==undefined&&row.included&&!row.syncLock&&row.layer!=='manual'&&visible.length+note.length+1<=48000)
    changes=[{kind:'paragraphText',paragraphId:row.paragraphId,expectedParagraphRevision:row.paragraphRevision,source:row.source,text:visible+'\n'+note}];
   else if(!row)changes=[{kind:'freeText',source:{kind:'manual'},text:note}];
   else changes=[{kind:'advisory',source:row.source,summary:'保留这一段的编辑状态。可在原编辑器核对：'+note}];
   const proposed=await this.tool(document,sessionId,{op:'p06.propose',...t,changes});
   if(proposed.status!=='advisory')return {summary:'当前授权或版本已变化，请重新读取。',changes:[]};
  }
  await this.inspect(document,g,t);
  return {summary:basis+(visible!==undefined?' 已读正文「'+visible.slice(0,240)+'」。':'')+(changes.length?' 建议：'+note:''),changes};
 }
 async tool(document:string,sessionId:string,input:unknown){
  if(!validAdviceRequest(input))throw Error('INVALID_REQUEST');
  const q=input,op=q.op;
  const unavailable=(reason:string)=>({op,status:'unavailable' as const,reason});
  const g=this.grants.get(document);
  if(!g?.ready||sessionId!==g.authority.sessionId||!this.ops(g).includes(op))return unavailable('UNAVAILABLE');
  try{
   const t=binding(q);
   if(op==='p06.checkOperation'){
    this.live(document,g);await g.authority.verify();this.live(document,g);
    if(!targetMatches(g.target,t))return unavailable('UNAVAILABLE');
    const found=await this.targets.check(q.operationId,t,sessionId,g.authority.grantId);
    const currentRevision=await this.targets.selectedRevision(t,document,g.visit);
    await g.authority.verify();this.live(document,g);
    return found.state==='recorded'?{op,status:'recorded',...t,operationId:q.operationId,currentRevision,
     outcome:found.receipt.kind==='undo'?'undone':'applied'}:unavailable('UNKNOWN');
   }
   const v=await this.inspect(document,g,t);
   if(q.draftRevision!==v.draftRevision)return unavailable('STALE_DRAFT');
   if(op==='p06.readDraft'){
    const rows=(v.editor?.paragraphs??[]).filter(p=>g.paragraphs.has(p.paragraphId));
    if(q.view==='outline')return {op,status:'ready',...t,projection:{view:q.view,paragraphs:rows.map(outline)}};
    const p=rows.find(p=>p.paragraphId===q.paragraphId);
    if(q.view!=='paragraph'||!p||!g.body)return unavailable('UNAVAILABLE');
    return {op,status:'ready',...t,projection:{view:q.view,paragraph:{...outline(p),text:p.currentText}}};
   }
   if(op==='p06.propose'){g.proposal={binding:t,changes:structuredClone(q.changes)};return {op,status:'advisory',...t,changes:q.changes};}
   if(q.expectedRevision!==v.draftRevision)return unavailable('STALE_DRAFT');
   const deltas=q.changes.map((c,i)=>delta(v,g,c,i));
   return {op,status:'preview',...t,expectedRevision:q.expectedRevision,capability:deltas.some(d=>d.selectable)?'trustedConfirm':'previewOnly',deltas};
  }catch(e){return unavailable(e instanceof Error&&e.message==='STALE_DRAFT'?'STALE_DRAFT':'UNAVAILABLE');}
 }
 async prepare(document:string,sessionId:string,t:DraftBinding,changeId:string,expected:AdviceChange[],undoOperationId?:string,verifySource?:()=>void){
  const g=this.grants.get(document);if(!g?.ready||sessionId!==g.authority.sessionId||!g.edit)denied();
  const v=await this.inspect(document,g,t);
  if(v.draftRevision!==t.draftRevision)throw Error('STALE_DRAFT');
  const proposal=g.proposal;
  let change:DraftChange;
  if(undoOperationId){
   if((await this.targets.check(undoOperationId,t,sessionId,g.authority.grantId)).state!=='recorded')denied();
   change={kind:'undo',originalOperationId:undoOperationId};
  }else{
   if(!proposal||!same(proposal.binding,t)||!same(proposal.changes,expected))throw Error('STALE_PREVIEW');
   const row=proposal.changes.map((c,i)=>delta(v,g,c,i)).find(d=>d.changeId===changeId);
   if(!row?.selectable){if(row?.reason==='LOCKED')throw Error('LOCKED');denied();}
   const c=row.change;
   if(c.kind==='paragraphText')change={kind:'paragraph',intent:{action:'edit',paragraphId:c.paragraphId,expectedRevision:c.expectedParagraphRevision,text:c.text}};
   else if(c.kind==='freeText')change={kind:'paragraph',intent:{action:'insert',text:c.text}};
   else return denied();
  }
  const check=()=>{verifySource?.();this.live(document,g);if(!undoOperationId&&g.proposal!==proposal)throw Error('STALE_PREVIEW');};
  const authority:DraftAuthority={...g.authority,check,
   verify:async()=>{await this.inspect(document,g,t);check();},
   committed:receipt=>{
    if(this.grants.get(document)===g&&g.target.draftRevision===t.draftRevision)
     g.target={...g.target,draftRevision:receipt.draftRevision};
   }};
  check();
  return this.targets.preview(t,change,document,check,authority);
 }
}
