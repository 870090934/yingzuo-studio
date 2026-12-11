import {registeredCameraRatio} from '../shared/camera-ratio';
import {photographyLibraries} from '../shared/parameter-catalog';
import {lookDraftId,type Ledger} from './look-draft';
import {createProfessionalGroupHost,type GroupGrant,type GroupConfirmation,type Withdrawal} from './professional-group';
import type {Store} from './store';
import {groupOwners,type GroupRequest,type GroupTicket} from '../shared/professional-group';
import {professionalMixKey,type ProfessionalMixRow,type ProfessionalMixSource} from '../shared/professional-mix';
import {readProfessionalMix} from './professional-mix';

interface Session {
 grant?:GroupGrant;
 confirmation?:GroupConfirmation;
 ticket?:GroupTicket;
 host:ReturnType<typeof createProfessionalGroupHost>;
 sources:ProfessionalMixSource[];
 rows:ProfessionalMixRow[];
 previewSequence:number;
}
type Message =
 | {op:'open';sources:ProfessionalMixSource[]}
 | {op:'close'|'cancel';visitId:string}
 | {op:'preview';visitId:string;request:GroupRequest}
 | {op:'confirm';visitId:string;confirmation:GroupConfirmation}
 | {op:'check';visitId:string;operationId:string;intentDigest:string}
 | {op:'undo';visitId:string;operationId:string;intentDigest:string;selection:Withdrawal[]};

export class WorkbenchGroup {
 private sessions=new Map<string,Session>();
 constructor(private db:Store){}
 async handle(documentId:string,message:Message){
  if(!documentId||!message)throw Error('请从独立工作台打开方案');
  if(message.op==='open'){
   const sources=message.sources;
   if(!Array.isArray(sources)||!sources.length||sources.length>8||sources[0]?.role!=='main'||
      sources.some((s,i)=>!s||typeof s.id!=='string'||!s.id||!Number.isSafeInteger(s.version)||s.version<1||
       s.role!==(i?'auxiliary':'main')||Object.keys(s).some(k=>!['id','version','role'].includes(k)))||
      new Set(sources.map(s=>s.id)).size!==sources.length)throw Error('请选择确切版本的主方案与辅助方案');
   const session:Session={sources,rows:[],previewSequence:0,host:createProfessionalGroupHost(this.db,
     ()=>this.sessions.get(documentId)===session?session.grant:undefined,()=>session.confirmation)};
   for(const [id,s] of this.sessions)if(s.grant&&s.grant.expiresAt<=Date.now())this.sessions.delete(id);
   this.sessions.set(documentId,session);
   const ledger=(await this.db.get('meta',lookDraftId))?.value as Ledger|undefined;
   if(!ledger||ledger.schema!==2||ledger.draft.storyboard)throw Error('请先在单张工作台载入专业配置');
   const refs=await Promise.all(sources.map(s=>this.db.get('templates',s.id)));
   if(refs.some((t,i)=>!t||t.deletedAt||t.kind!=='generation'||t.version!==sources[i].version||!t.photography))throw Error('方案已变化，请重新选择');
   const {view}=await readProfessionalMix(this.db,{sources,scope:{kind:'workbench'}},new Set<string>(groupOwners));
   if(this.sessions.get(documentId)!==session||ledger.revision!==view.revision)throw Error('方案或草稿已变化');
   const visitId=crypto.randomUUID();
   session.grant={workspaceId:'local-workbench',actorId:'local-user',visitId,creationKey:ledger.creationKey,
    scopeRevision:ledger.revision,expiresAt:Date.now()+15*60_000,owners:[...groupOwners],sourceIds:sources.map(s=>s.id),purposes:['read','apply','undo']};
   session.rows=view.rows;
   const ratios=view.rows.filter(r=>r.target.owner==='camera_variation'&&r.target.field==='aspect_ratio').flatMap(row=>
    row.options.map(option=>[option.id,registeredCameraRatio(photographyLibraries.camera_variation,option.id)??null]));
   return {visitId,creationKey:ledger.creationKey,draftRevision:ledger.revision,rows:view.rows,
    currentOutputRatio:ledger.prefs.quick.ratio,outputRatios:Object.fromEntries(ratios)};
  }
  const s=this.sessions.get(documentId);
  if(!s?.grant||message.visitId!==s.grant.visitId||s.grant.expiresAt<=Date.now())throw Error('核对会话已过期，请重新打开');
  if(message.op==='close'){this.sessions.delete(documentId);return true;}
  if(message.op==='check')return s.host.check(message.operationId,message.intentDigest);
  if(message.op==='cancel'){++s.previewSequence;if(s.ticket)s.host.cancel(s.ticket.token);s.ticket=undefined;return true;}
  if(message.op==='preview'||message.op==='undo'){
   const sequence=++s.previewSequence;
   if(s.ticket)s.host.cancel(s.ticket.token);
   s.ticket=undefined;
   if(message.op==='preview'&&message.request.sources.some(ref=>!s.sources.some(t=>t.id===ref.id&&t.version===ref.version&&t.role===ref.role)))throw Error('预览来源与当前选择不符');
   if(message.op==='preview'){
    const q=message.request;
    for(const key of q.selected){
     const row=s.rows.find(r=>r.key===key);
     if(!row||!['available','conflict'].includes(row.status))throw Error('该字段当前不可采用');
     if(row.status==='conflict'&&!row.options.some(o=>o.id===q.resolutions?.[key]))throw Error('请明确选择冲突字段的采用值');
     const expected=new Set(row.options.flatMap(option=>option.sources.map(source=>source.id)));
     const supplied=q.sources.filter(source=>source.targets?.some(t=>professionalMixKey(t)===key));
     if(supplied.length!==expected.size||supplied.some(source=>!expected.has(source.id)))throw Error('字段来源已变化，请重新核对');
    }
   }
   const ticket=message.op==='preview'?await s.host.planGroup(message.request):await s.host.planUndo(message.operationId,message.intentDigest,message.selection);
   if(sequence!==s.previewSequence){s.host.cancel(ticket.token);throw Error('该差异已被替换');}
   s.ticket=ticket;return ticket;
  }
  if(message.op==='confirm'){
   const c=message.confirmation;
   if(!s.ticket||s.ticket.token!==c?.token||s.ticket.action!==c.action||s.ticket.intentDigest!==c.intentDigest||s.confirmation)
    return {state:'rejected',reason:'请重新核对组合差异'};
   s.confirmation=c;
   try{return {state:'recorded',receipt:await s.host.confirm(c)};}
   catch(e){return {state:'rejected',reason:e instanceof Error?e.message:'组合事务未完成'};}
   finally{s.confirmation=undefined;s.ticket=undefined;}
  }
  throw Error('未知组合操作');
 }
}
