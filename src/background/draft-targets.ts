import {executionOperationKey,type StoredExecution} from './draft-execution';
import type {ExecutionAdapter} from './p06-execution-adapter';
import type {DraftScope,DraftTarget,DraftBinding,DraftView,DraftChange,DraftReceipt,DraftPreview} from '../shared/draft-target';
import {isSeries} from '../shared/draft-target';
import {draftSignature} from '../shared/draft-comparison';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import {readStoryboardPlan,storyboardInputs} from '../shared/storyboard';
import {sha256} from '../shared/sha256';
import {sourceProjection} from './p06-source-projection';
import {recipeContribution} from './p06-recipe-source';
import {compileParagraphOutput,type ExecutionCapture} from './paragraph-output';
import {editorText,effectiveText,type ParagraphEditor} from '../shared/draft-paragraphs';
import {applyParagraph,asFullText,fromLegacy,undoParagraph,updateSources,validateParagraph,validateSize,type Contribution} from './paragraph-edit';
import type {AssetMeta,Job} from '../shared/types';
import {lookDraftId,paragraphSourceRevision,type ParagraphOwner,type Ledger} from './look-draft';
import type {JobManager} from './jobs';
import type {Store} from './store';

type Writes=Parameters<Store['write']>[0];
type Cell={editor?:ParagraphEditor;text?:string;locked?:boolean;textOwner?:string;lockOwner?:string};
interface RecordDraft {id:string;revision:number;name:string;scope:DraftScope;sourceId?:string;sourceVersion?:number;ledgerId?:string;cells:Record<string,Cell>}
interface RecordOp {overallOwner?:string;beforeCellPresent?:boolean;adviceGrantId?:string;adviceSessionId?:string;receipt:DraftReceipt;signature:string;before?:Cell;editorBefore?:ParagraphEditor;editorAfter?:ParagraphEditor;field?:'text'|'locked'}
export interface DraftAuthority {grantId?:string;sessionId:string;check:()=>void;verify:()=>Promise<void>;guards:Writes;committed?:(r:DraftReceipt)=>void}
interface Plan {overallOwner?:string;authority?:DraftAuthority;view:DraftPreview;document:string;expires:number;identity:string}
const draftKey=(id:string)=>'p06:s1:draft:'+id;
const opKey=(id:string)=>'p06:s1:op:'+id;
const equal=(a:unknown,b:unknown)=>draftSignature(a)===draftSignature(b);
function fail(code:string):never{throw Error(code);}
function id(value:unknown):string{
 if(typeof value!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(value))fail('INVALID_ID');
 return value;
}
function scopeOf(input:DraftScope):DraftScope{
 if(!input||typeof input!=='object')fail('SCOPE_MISMATCH');
 if(input.kind==='single'&&Object.keys(input).length===1)return {kind:'single'};
 if(input.kind==='localEdit'&&Object.keys(input).length===3)return {kind:'localEdit',creationId:id(input.creationId),baseAssetId:id(input.baseAssetId)};
 if(isSeries(input)&&Number.isSafeInteger(input.planRevision)&&input.planRevision>=1){
  const data={planId:id(input.planId),planRevision:input.planRevision};
  if(input.kind==='seriesGlobal'&&Object.keys(input).length===3)return {kind:'seriesGlobal',...data};
  if(input.kind==='seriesShot'&&Object.keys(input).length===4)return {kind:'seriesShot',...data,shotId:id(input.shotId)};
 }
 return fail('SCOPE_MISMATCH');
}
const root=(s:DraftScope):DraftScope=>s.kind==='seriesShot'?{kind:'seriesGlobal',planId:s.planId,planRevision:s.planRevision}:s;
const slot=(s:DraftScope)=>s.kind==='seriesShot'?'shot:'+s.shotId:'root';
function activeAsset(a:AssetMeta|undefined){return !!a&&!a.deletedAt&&!isClassifiedAsset(a);}
function validateChange(change:DraftChange){
 if(!change||Object.keys(change).length!==2)fail('INVALID_CHANGE');
 switch(change.kind){
  case 'paragraph':validateParagraph(change.intent);return;
  case 'text':if(typeof change.text==='string'&&change.text.length<=48000)return;break;
  case 'lock':if(typeof change.locked==='boolean')return;break;
  case 'adopt':id(change.jobId);return;
  case 'undo':id(change.originalOperationId);return;
 }
 fail('INVALID_CHANGE');
}

function inheritingShotIds(d:RecordDraft,shots:string[]){
 return shots.filter(id=>{
  const cell=d.cells['shot:'+id];
  return cell?.text===undefined&&!cell?.editor;
 });
}
function currentEditor(d:RecordDraft,scope:DraftScope):ParagraphEditor{
 const local=d.cells[slot(scope)];
 const inherit=scope.kind==='seriesShot'&&local?.text===undefined&&!local?.editor;
 const cell=inherit?d.cells.root:local;
 const doc=cell?.editor?structuredClone(cell.editor):fromLegacy(cell?.text,'legacy-'+d.id+'-'+slot(scope));
 if(inherit&&cell?.editor)for(const p of doc.paragraphs)p.paragraphId='inherit-'+scope.shotId+'-'+p.paragraphId;
 return doc;
}

export class DraftTargets {
 private previews=new Map<string,Plan>();
 private adviceReceipts=new Map<string,{document:string;authority:DraftAuthority}>();
 cancelPreview(document:string,id:string){if(this.previews.get(id)?.document===document)this.previews.delete(id);}
 private active=new Map<string,{key:string;verified:boolean}>();
 constructor(private db:Store,private initialLedger:()=>Promise<Ledger>,private executionPolicy?:ExecutionAdapter){}
 private async row(draftId:string){
  const d=(await this.db.get('meta',draftKey(id(draftId))))?.value as RecordDraft|undefined;
  if(!d)fail('DENIED');return d;
 }
 private async operation(operationId:string){return (await this.db.get('meta',opKey(id(operationId))))?.value as RecordOp|undefined;}
 // The exact same predicates are evaluated again on the rows in the committing IDB transaction.
 private async sourceGuards(d:RecordDraft,scope:DraftScope,latest=false,initial?:Ledger){
  const guards:Writes=[];let shots:string[]=[];
  if(d.sourceId){
   const verify=(asset:AssetMeta|undefined)=>{if(!activeAsset(asset)||asset!.createdAt!==d.sourceVersion)fail('DENIED');};
   verify(await this.db.get('assets',d.sourceId));
   const image=(row:{blob?:Blob}|undefined)=>{if(!row?.blob?.size)fail('DENIED');};
   image(await this.db.get('images',d.sourceId));
   guards.push({table:'assets',id:d.sourceId,update:verify},{table:'images',id:d.sourceId,update:image});
  }
  if(isSeries(scope)&&isSeries(d.scope)&&scope.planId===d.scope.planId){
   const verify=(row:{value:Ledger}|undefined)=>{
    const p=row?.value.draft.storyboard;
    if(!p||row?.value.creationKey!==d.ledgerId||p.id!==scope.planId||row.value.draft.sourceId!==d.sourceId)fail('SCOPE_MISMATCH');
    const plan=readStoryboardPlan(p);if(!latest&&plan.revision!==scope.planRevision)fail('SOURCE_STALE');
    shots=plan.shots.map(s=>s.id);
    if(scope.kind==='seriesShot'&&!shots.includes(scope.shotId))fail('SCOPE_MISMATCH');
    return plan.revision;
   };
   const row=await this.db.get('meta',lookDraftId);
   const revision=verify((row??(initial&&{value:initial})) as {value:Ledger}|undefined);
   guards.push({table:'meta',id:lookDraftId,update:r=>{if(!r&&initial){verify({value:initial});return {id:lookDraftId,value:initial};}if(verify(r)!==revision)fail('SOURCE_STALE');}});
   return {guards,shots,scope:{...scope,planRevision:revision}};
  }
  if(!equal(scope,d.scope)||isSeries(scope))fail('SCOPE_MISMATCH');
  if(scope.kind==='localEdit'){
   const verify=(c:{assetId:string}|undefined)=>{if(c?.assetId!==scope.baseAssetId||scope.baseAssetId!==d.sourceId)fail('DENIED');};
   verify(await this.db.get('creations',scope.creationId));guards.push({table:'creations',id:scope.creationId,update:verify});
  }
  return {guards,shots,scope};
 }
 private guardDraft(d:RecordDraft):Writes[number]{return {table:'meta',id:draftKey(d.id),update:r=>{if(r?.value.revision!==d.revision)fail('STALE_DRAFT');}};}
 private async record(op:RecordOp,guards:Writes){
  const key=opKey(op.receipt.operationId);
  try{await this.db.write([...guards,{table:'meta',id:key,update:r=>{if(r)fail('OPERATION_USED');return {id:key,value:op};}}],true);}
  catch(e){const previous=await this.operation(op.receipt.operationId);if(!previous)throw e;return this.replay(previous,op.signature);}
  return op.receipt;
 }
 private async replay(op:RecordOp,signature:string){
  if(op.signature!==signature)fail('OPERATION_MISMATCH');
  const d=await this.row(op.receipt.draftId);await this.sourceGuards(d,op.receipt.scope,true);return op.receipt;
 }
 async list(){
  const all=await this.db.all('meta');const results:({name:string}&DraftTarget)[]=[];
  for(const row of all){if(!row.id.startsWith('p06:s1:draft:'))continue;
   const d=row.value as RecordDraft;try{const {scope}=await this.sourceGuards(d,d.scope,true);results.push({draftId:d.id,scope,name:d.name});}
   catch(e){if(!(e instanceof Error&&['DENIED','SCOPE_MISMATCH','SOURCE_STALE'].includes(e.message)))throw e;}
  }return results;
 }
 async create(operationId:string,name:string,input:DraftScope,sourceId?:string,checkVisit?:()=>void){
  id(operationId);const scope=scopeOf(input);if(scope.kind==='seriesShot'||typeof name!=='string'||!name.trim()||name.length>80)fail('INVALID_CREATE');
  if(sourceId!==undefined)id(sourceId);
  const signature=draftSignature({kind:'create',scope,name,sourceId})!;const old=await this.operation(operationId);if(old)return this.replay(old,signature);
  checkVisit?.();
  const d:RecordDraft={id:crypto.randomUUID(),revision:0,name,scope,cells:{}};
  let initial:Ledger|undefined;
  if(isSeries(scope)){
   const ledger=(await this.db.get('meta',lookDraftId))?.value as Ledger|undefined??(initial=await this.initialLedger());
   d.ledgerId=ledger.creationKey;d.sourceId=ledger.draft.sourceId;
   if(d.sourceId!==sourceId)fail('SOURCE_STALE');
  }else {if(scope.kind==='localEdit'&&sourceId!==undefined&&sourceId!==scope.baseAssetId)fail('SCOPE_MISMATCH');d.sourceId=scope.kind==='localEdit'?scope.baseAssetId:sourceId;}
  if(d.sourceId)d.sourceVersion=(await this.db.get('assets',d.sourceId))?.createdAt;
  const {guards}=await this.sourceGuards(d,scope,false,initial);
  const receipt:DraftReceipt={kind:'create',operationId,draftId:d.id,draftRevision:0,scope,changed:true};
  return this.record({receipt,signature},[...guards,{table:'meta',id:draftKey(d.id),update:row=>{checkVisit?.();if(row)fail('OPERATION_USED');return {id:draftKey(d.id),value:d};}}]);
 }
 // Capture the document's current visit synchronously at RPC ingress, before readiness, queues or original-number I/O.
 hasSelection(document:string){return !!this.active.get(document)?.key;}
 capture(document:string):()=>void{
  let visit=this.active.get(document);
  if(!visit){visit={key:'',verified:false};this.active.set(document,visit);}
  return ()=>{if(this.active.get(document)!==visit)fail('SCOPE_MISMATCH');};
 }
 beginRead(target:DraftTarget,document:string){
  const key=draftSignature({draftId:id(target.draftId),scope:scopeOf(target.scope)})!;
  if(this.active.get(document)?.key!==key){this.close(document);this.active.set(document,{key,verified:false});}
  return this.capture(document);
 }
 async read(target:DraftTarget,document?:string,arrival?:()=>void):Promise<DraftView>{
  const checkVisit=arrival??(document?this.beginRead(target,document):undefined);
  const d=await this.row(target.draftId),scope=scopeOf(target.scope);
  const {shots}=await this.sourceGuards(d,scope);const c=d.cells[slot(scope)]??{};
  checkVisit?.();if(document)this.active.get(document)!.verified=true;
  const history=(await this.db.all('jobs')).filter(j=>j.draftTarget?.draftId===d.id&&
   (isSeries(scope)&&isSeries(j.draftTarget.scope)?slot(j.draftTarget.scope)===slot(scope)&&scope.planId===j.draftTarget.scope.planId:equal(j.draftTarget.scope,scope)));
  const currentOwners=await Promise.all([c.textOwner,c.lockOwner].map(key=>key?this.operation(key):undefined));
  const lastChange=currentOwners.flatMap(op=>op?.receipt.kind==='confirm'&&op.receipt.changed?[op.receipt]:[]).sort((a,b)=>b.draftRevision-a.draftRevision)[0];
  const inheritingShots=scope.kind==='seriesGlobal'?inheritingShotIds(d,shots):undefined;
  checkVisit?.();return {draftId:d.id,draftRevision:d.revision,scope,shots,
   ...(inheritingShots?{inheritingShots,lockedInheritor:inheritingShots.some(id=>d.cells['shot:'+id]?.locked)}:{}),name:d.name,sourceId:d.sourceId,lastChange,
   locked:!!c.locked||scope.kind==='seriesShot'&&!!d.cells.root?.locked,
   editor:currentEditor(d,scope),text:editorText(currentEditor(d,scope)),inherited:scope.kind==='seriesShot'&&c.text===undefined&&!c.editor,
   history:history.map(j=>({jobId:j.id,draftRevision:j.draftTarget!.draftRevision,status:j.status}))};
 }
 close(document:string){for(const [id,r] of this.adviceReceipts)if(r.document===document)this.adviceReceipts.delete(id);this.active.delete(document);for(const [k,p] of this.previews)if(p.document===document)this.previews.delete(k);}
 async selectedRevision(target:DraftTarget,document:string,visit:()=>void){
  visit();this.selected(target,document);
  const draft=await this.row(target.draftId);
  await this.sourceGuards(draft,scopeOf(target.scope));
  visit();this.selected(target,document);return draft.revision;
 }
 async verifyRevision(target:DraftTarget,expected:number){
  if((await this.row(target.draftId)).revision!==expected)fail('STALE_DRAFT');
 }
 async inspectSelected(target:DraftTarget,document:string,visit=this.capture(document)){
  visit();this.selected(target,document);
  const result=await this.read(target,undefined,visit);visit();this.selected(target,document);return result;
 }
 private selected(target:DraftTarget,document:string){const selection=this.active.get(document);if(!selection?.verified||selection.key!==draftSignature({draftId:target.draftId,scope:target.scope}))fail('SCOPE_MISMATCH');return selection;}
 private async approvedBlocks(d:RecordDraft,scope:DraftScope,guards:Writes,bound:{ledgerId:string;revision:number}[]):Promise<Contribution[]>{
  if(scope.kind==='localEdit')fail('SOURCE_UNMAPPED');
  const ledger=(await this.db.get('meta',lookDraftId))?.value as Ledger|undefined;
  if(!ledger||!d.sourceId||ledger.draft.sourceId!==d.sourceId||isSeries(scope)&&d.ledgerId!==ledger.creationKey)fail('SOURCE_UNMAPPED');
  const approved=(l:Ledger)=>{
   const inputs=l.draft.inputs;if(!inputs)return [];
   if(scope.kind!=='seriesShot')return inputs.parameters??[];
   const shot=readStoryboardPlan(l.draft.storyboard).shots.find(s=>s.id===scope.shotId);
   if(!shot)fail('SCOPE_MISMATCH');return storyboardInputs(inputs,shot).parameters??[];
  };
  const blocks=approved(ledger),basis=draftSignature(blocks);
  bound.push({ledgerId:ledger.creationKey,revision:ledger.revision});
  guards.push({table:'meta',id:lookDraftId,update:r=>{
   const now=r?.value as Ledger|undefined;
   if(now?.creationKey!==ledger.creationKey||now.revision!==ledger.revision||now.draft.sourceId!==d.sourceId||draftSignature(approved(now))!==basis)fail('SOURCE_STALE');
  }});
  if(currentEditor(d,scope).paragraphs.some(p=>p.source.kind==='professional'&&p.source.objectId!==ledger.creationKey))fail('SOURCE_STALE');
  return Promise.all(blocks.map(async b=>({mapping:await sourceProjection(this.db,ledger,{draftId:d.id,scope},b,guards),source:{kind:'professional' as const,objectId:ledger.creationKey,version:await sha256(new TextEncoder().encode(draftSignature(b)!)),contributionKey:b.id,generation:paragraphSourceRevision(ledger,b.id as ParagraphOwner)},text:b.text})));
 }
 private async approvedRecipe(d:RecordDraft,scope:DraftScope,guards:Writes,basis:{ledgerId:string;revision:number}[]):Promise<Contribution[]>{
  if(scope.kind==='localEdit')fail('SOURCE_UNMAPPED');
  const ledger=(await this.db.get('meta',lookDraftId))?.value as Ledger|undefined;
  if(!ledger||!d.sourceId||ledger.draft.sourceId!==d.sourceId||isSeries(scope)&&ledger.creationKey!==d.ledgerId)fail('SOURCE_UNMAPPED');
  basis.push({ledgerId:ledger.creationKey,revision:ledger.revision});
  guards.push({table:'meta',id:lookDraftId,update:row=>{
   const live=row?.value as Ledger|undefined;
   if(live?.creationKey!==ledger.creationKey||live?.revision!==ledger.revision)fail('SOURCE_STALE');
  }});
  const id=ledger.draft.inputs?.generationRecipeId;
  if(!id||!ledger.draft.inputs?.recipe)return [];
  const template=await this.db.get('templates',id);
  const contribution=await recipeContribution(ledger,template);
  guards.push({table:'templates',id,update:row=>{if(!equal(row,template))fail('SOURCE_STALE');}});
  return contribution?[contribution]:[];
 }
 private async reverseSource(d:RecordDraft,scope:DraftScope,jobId:string,guards:Writes,requireInitialRevision:boolean):Promise<Contribution>{
  const original=await this.db.get('jobs',id(jobId));
  const check=(j:Job|undefined)=>{
   if(!j||j.kind!=='reverse'||!j.reversePrompt||j.status!=='done'||j.snapshot.sourceId!==d.sourceId||j.draftTarget?.draftId!==d.id||!equal(j.draftTarget.scope,scope)||requireInitialRevision&&j.draftTarget.draftRevision!==d.revision)fail('SOURCE_STALE');
   return j;
  };
  const j=check(original);
  if(j.execution){
   const execution=j.execution,operation=j.draftOperationId;
   const returned=execution.reverseResult;
   if(!operation||operation!==execution.operationId||!returned||returned.text!==j.reversePrompt||
      returned.attemptId!==execution.plannedAttemptId||returned.attemptId!==j.nativeReverseId)fail('SOURCE_STALE');
   const key=executionOperationKey(operation);
   const permit=()=>{
    if(!this.executionPolicy||this.executionPolicy.domain!==execution.domain||!this.executionPolicy.history(j)?.fields.includes('jobIdentity'))fail('DENIED');
   };
   const verify=(value:unknown)=>{
    permit();
    const entry=value as StoredExecution|undefined,receipt=entry?.receipt;
    if(!receipt||entry?.domain!==execution.domain||entry.revision!==execution.revision||
       receipt.action!==execution.action||receipt.operationId!==operation||!receipt.jobIds.includes(j.id)||
       receipt.draftId!==d.id||receipt.frozenDraftRevision!==j.draftTarget!.draftRevision||!equal(receipt.scope,scope))fail('SOURCE_STALE');
   };
   verify((await this.db.get('meta',key))?.value);
   guards.push({table:'meta',id:key,update:row=>verify(row?.value),beforeCommit:permit});
  }else{
   const op=j.draftOperationId&&await this.operation(j.draftOperationId);
   if(!op||op.receipt.kind!=='reverse'||op.receipt.jobId!==j.id||op.receipt.draftRevision!==j.draftTarget!.draftRevision||op.receipt.draftId!==d.id||!equal(op.receipt.scope,scope))fail('SOURCE_STALE');
  }
  guards.push({table:'jobs',id:jobId,update:r=>{if(!equal(check(r),j))fail('SOURCE_STALE');}});
  return {source:{kind:'reverse',objectId:j.id,contributionKey:'prompt',version:await sha256(new TextEncoder().encode(j.reversePrompt!))},text:j.reversePrompt!};
 }
 async executionInputs(target:DraftBinding,document:string,visit:()=>void,shotIds:readonly string[],capture:ExecutionCapture){
  visit();this.selected(target,document);
  const d=await this.row(target.draftId),scope=scopeOf(target.scope);
  const {guards,shots}=await this.sourceGuards(d,scope);
  if(d.revision!==target.draftRevision)fail('STALE_DRAFT');
  const stored=(await this.db.get('meta',lookDraftId))?.value as Ledger|undefined;
  const host=stored??await this.initialLedger();
  guards.push(this.guardDraft(d),{table:'meta',id:lookDraftId,update:row=>{
   if(!stored||!equal(row?.value,stored))fail('STALE_PREFLIGHT');
  }});
  const scopes:DraftScope[]=[];
  if(isSeries(scope)){
   if(!shotIds.length||new Set(shotIds).size!==shotIds.length||!equal(shots.filter(id=>shotIds.includes(id)),shotIds)||
      scope.kind==='seriesShot'&&(shotIds.length!==1||shotIds[0]!==scope.shotId))fail('SCOPE_MISMATCH');
   scopes.push(...shotIds.map(shotId=>({...scope,kind:'seriesShot' as const,shotId})));
  }else{if(shotIds.length)fail('SCOPE_MISMATCH');scopes.push(scope);}
  for(const currentScope of scopes){
   const editor=currentEditor(d,currentScope);
   if(editor.paragraphs.some(p=>p.source.kind==='professional'&&p.participates&&p.state!=='removed'&&p.source.objectId!==stored?.creationKey))fail('SOURCE_STALE');
   await compileParagraphOutput(this.db,editor,currentScope,d.sourceId,host,d.id,capture);
  }
  visit();this.selected(target,document);await this.verifyRevision(target,d.revision);visit();
  return {guards,host,stored:!!stored};
 }
 async output(target:DraftBinding,document:string,visit=this.capture(document)){
  visit();this.selected(target,document);const d=await this.row(target.draftId),scope=scopeOf(target.scope);await this.sourceGuards(d,scope);
  if(d.revision!==target.draftRevision)fail('STALE_DRAFT');
  const storedHost=async()=>(await this.db.get('meta',lookDraftId))?.value as Ledger|undefined;
  const originalLedger=await storedHost(),host=originalLedger??await this.initialLedger();
  const ledgerId=originalLedger?.creationKey;
  const compile=async(currentScope:DraftScope)=>{
   const editor=currentEditor(d,currentScope);
   if(editor.paragraphs.some(p=>p.source.kind==='professional'&&p.participates&&p.state!=='removed'&&p.source.objectId!==ledgerId))fail('SOURCE_STALE');
   return compileParagraphOutput(this.db,editor,currentScope,d.sourceId,host,d.id);
  };
  let result;
  if(scope.kind==='seriesGlobal'&&Object.keys(d.cells).some(key=>key.startsWith('shot:'))){
   const shots=readStoryboardPlan(host.draft.storyboard).shots;
   const perShot=await Promise.all(shots.map(shot=>compile({...scope,kind:'seriesShot',shotId:shot.id})));
   const outputs=perShot.flatMap(item=>item.outputs),globalEditor=currentEditor(d,scope);
   const inputs=host.draft.inputs;
   const show=inputs?.recipe!==false&&(!inputs?.generationRecipeId||inputs.includePanelPrompt===true);
   result={text:show?effectiveText({...globalEditor,paragraphs:globalEditor.paragraphs.filter(p=>p.source.kind!=='professional'&&p.source.kind!=='recipe')}):'',participates:globalEditor.participates,outputs,compiled:outputs.map(o=>o.compiled).join('\n\n')};
  }else result=await compile(scope);
  const currentLedger=await storedHost(),currentHost=currentLedger??await this.initialLedger();
  if(originalLedger?.revision!==currentLedger?.revision||ledgerId!==currentLedger?.creationKey||!equal(host.draft,currentHost.draft)||!equal(host.prefs,currentHost.prefs))fail('SOURCE_STALE');
  const latest=await this.row(target.draftId);await this.sourceGuards(latest,scope);visit();if(latest.revision!==d.revision)fail('STALE_DRAFT');return result;
 }
 private async effect(binding:DraftBinding,change:DraftChange,seed:string,authority?:DraftAuthority,overallOwner?:string){
  validateChange(change);const scope=scopeOf(binding.scope),d=await this.row(binding.draftId);
  const {guards,shots}=await this.sourceGuards(d,scope);
  const sourceBasis:{ledgerId:string;revision:number}[]=[];
  const recipe=()=>this.approvedRecipe(d,scope,guards,sourceBasis);
  const approved=()=>this.approvedBlocks(d,scope,guards,sourceBasis);
  if(binding.draftRevision!==d.revision)fail('STALE_DRAFT');
  let restoredCell:{present:boolean;value:Cell}|undefined;
  const cell=d.cells[slot(scope)]??{}, inherited=scope.kind==='seriesShot'&&d.cells.root?.locked;
  let field:'locked'|'text'='text',after:string|boolean|undefined,editor:ParagraphEditor|undefined;
  const current=currentEditor(d,scope);
  if(change.kind==='undo'){
   const original=await this.operation(change.originalOperationId);
   if(!original||original.receipt.kind!=='confirm'||!original.field||!original.receipt.changed||
    original.receipt.draftId!==d.id||!equal(original.receipt.scope,scope))fail('UNDO_UNAVAILABLE');
   if(original.overallOwner!==overallOwner)fail('UNDO_UNAVAILABLE');
   if(overallOwner){
    if(original.receipt.draftRevision!==d.revision||cell.textOwner!==original.receipt.operationId)fail('SUCCESSOR');
    restoredCell={present:original.beforeCellPresent===true,value:original.before??{}};
   }
   if(original.adviceSessionId&&(original.adviceSessionId!==authority?.sessionId||original.adviceGrantId!==authority?.grantId))fail('DENIED');
   field=original.field;const latest=cell[field==='text'?'textOwner':'lockOwner']===change.originalOperationId;
   if(original.editorBefore&&original.editorAfter){
    editor=undoParagraph(original.editorBefore,original.editorAfter,current,d.revision+1,latest);
    if(!editor.clearIntent){
     let blocks:Contribution[]|undefined;
     for(const p of editor.paragraphs){
      const source=p.source;
      if(!('objectId' in source)||p.state!=='active')continue;
      const old=current.paragraphs.find(row=>row.paragraphId===p.paragraphId);
      if(old?.state==='active'&&old.participates&&!current.clearIntent&&equal(old.source,source))continue;
      const available=source.kind==='reverse'?[await this.reverseSource(d,scope,source.objectId,guards,false)]:source.kind==='recipe'?await recipe():(blocks??=await approved());
      if(!available.some(item=>equal(item.source,source)&&(!p.mapping||equal(item.mapping,p.mapping))))fail('SOURCE_STALE');
     }
    }
   if(scope.kind==='seriesShot'&&original.before?.text===undefined&&!original.before?.editor){
     if(!latest)fail('SUCCESSOR');
     const unbound={...d,cells:{...d.cells,[slot(scope)]:{...cell,text:undefined,editor:undefined}}};
     if(!equal(currentEditor(unbound,scope),original.editorBefore))fail('SUCCESSOR');
     editor=undefined;after=undefined;
    }
   }else{
    if(!latest)fail('SUCCESSOR');after=original.before?.[field];if(field==='text')editor=original.before?.editor;
   }
   if(field==='text'&&current.paragraphs.some(p=>p.locked)&&!equal(current.paragraphs.filter(p=>p.locked),editor?.paragraphs.filter(p=>p.locked)??[]))fail('LOCKED');
  }else if(change.kind==='lock'){field='locked';after=change.locked;}
  else if(change.kind==='paragraph'){
   const a=change.intent;
   if((inherited||cell.locked)&&['sync','syncProfessional','syncRecipe','adoptReverse','restoreAuto'].includes(a.action))fail('LOCKED');
   if(authority&&a.action==='edit'){
    const p=current.paragraphs.find(row=>row.paragraphId===a.paragraphId);
    if(!p||p.locked||p.manuallyEdited||!p.participates||p.state!=='active'||current.clearIntent||cell.locked||inherited)fail('LOCKED');
    if(p.source.kind==='reverse'&&!equal((await this.reverseSource(d,scope,p.source.objectId,guards,false)).source,p.source))fail('SOURCE_STALE');
   }
   let sources:Contribution[]|undefined;
   if(a.action==='syncProfessional')sources=await approved();
   if(a.action==='sync')sources=(await approved()).filter(b=>['lighting','camera_variation'].includes(b.source.contributionKey));
   if(a.action==='syncRecipe')sources=await recipe();
   if(a.action==='adoptReverse')sources=[await this.reverseSource(d,scope,a.jobId,guards,false)];
   if(a.action==='restoreAuto'||a.action==='restore'){
    const p=current.paragraphs.find(p=>p.paragraphId===a.paragraphId);
    if(p&&'objectId' in p.source){
     sources=p.source.kind==='reverse'?[await this.reverseSource(d,scope,p.source.objectId,guards,false)]:p.source.kind==='recipe'?await recipe():await approved();
     const previous=p.source;
     if(a.action==='restore'&&!sources.some(({source})=>source.kind===previous.kind&&source.objectId===previous.objectId&&source.contributionKey===previous.contributionKey&&source.version===previous.version))fail('SOURCE_STALE');
    }else if(a.action==='restoreAuto')fail('SOURCE_UNMAPPED');
   }
   editor=applyParagraph(current,a,d.revision+1,seed,sources);validateSize(editor);
  }else if(change.kind==='text'){
   const p=current.paragraphs[0];
   if(change.text===''||current.mode==='fullText'||current.clearIntent||current.paragraphs.length>1||p&&('objectId' in p.source||p.state!=='active'||!p.participates))editor=asFullText(current,change.text,d.revision);
   else if(!p)editor=applyParagraph(current,{action:'insert',text:change.text},d.revision+1,seed);
   else editor=applyParagraph(current,{action:'edit',paragraphId:p.paragraphId,expectedRevision:p.paragraphRevision,text:change.text},d.revision+1,seed);
  }
  else{
   const source=await this.reverseSource(d,scope,change.jobId,guards,true);
   // This original S1 control explicitly replaces the simple panel text. Never retire protected structure implicitly.
   const p=current.paragraphs[0];
   if(current.paragraphs.length===1&&!('objectId' in p.source)&&p.state==='active'&&p.participates&&!p.locked){
    p.state='removed';p.paragraphRevision=d.revision+1;
   }
   editor=updateSources(current,[source],'reverse',d.revision+1,seed);
  }
  // A manual edit names this field explicitly. The sync lock protects automatic adoption and rollback.
  if(change.kind!=='text'&&change.kind!=='paragraph'&&(inherited||field==='text'&&cell.locked))fail('LOCKED');
  // A global text edit also affects every inheriting shot. A locked inheritor vetoes the whole edit.
  if(scope.kind==='seriesGlobal'&&field==='text'&&inheritingShotIds(d,shots).some(id=>d.cells['shot:'+id]?.locked))fail('LOCKED');
  return {d,cell,scope,guards,field,after,editor,sourceBasis,restoredCell};
 }
 async preview(binding:DraftBinding,change:DraftChange,document:string,checkVisit=this.capture(document),authority?:DraftAuthority,overallOwner?:string){
  checkVisit();
  if(!binding||Object.keys(binding).sort().join(',')!=='draftId,draftRevision,scope'||!Number.isSafeInteger(binding.draftRevision))fail('INVALID_REQUEST');
  const selection=this.selected(binding,document);const previewId=crypto.randomUUID();const e=await this.effect(binding,change,previewId,authority,overallOwner);
  const before=e.field==='locked'?!!e.cell.locked:editorText(currentEditor(e.d,e.scope));
  const identity=draftSignature({binding,change,cell:e.cell,after:e.after,editor:e.editor,sourceBasis:e.sourceBasis})!;
  const previewDigest=await sha256(new TextEncoder().encode(identity));
  const view:DraftPreview={draftId:binding.draftId,scope:e.scope,draftRevision:e.d.revision,change,before,editorAfter:e.editor,after:e.editor?editorText(e.editor):e.after??(e.field==='locked'?false:e.scope.kind==='seriesShot'?editorText(currentEditor(e.d,root(e.scope))):''),
   previewId,previewDigest};
  for(const [k,p] of this.previews)if(p.expires<=Date.now())this.previews.delete(k);
  if(this.active.get(document)!==selection)fail('SCOPE_MISMATCH');
  authority?.check();this.previews.set(previewId,{authority,overallOwner,view,document,identity,expires:Date.now()+300000});return view;
 }
 async confirm(binding:DraftBinding,previewId:string,previewDigest:string,operationId:string,document:string,checkVisit=this.capture(document),overall?:{owner:string;writes:(receipt:DraftReceipt)=>Writes}){
  id(operationId);const signature=draftSignature({binding,previewId,previewDigest})!;
  const old=await this.operation(operationId);
  if(old){
   if(old.overallOwner!==overall?.owner)fail('DENIED');
   if(old.adviceSessionId){
    const known=this.adviceReceipts.get(operationId);
    if(!known||known.document!==document||known.authority.sessionId!==old.adviceSessionId)fail('DENIED');
    await known.authority.verify();known.authority.check();checkVisit();this.selected(binding,document);
   }
   return this.replay(old,signature);
  }
  checkVisit();this.selected(binding,document);
  const plan=this.previews.get(previewId);if(!plan||plan.overallOwner!==overall?.owner||plan.document!==document||plan.expires<=Date.now()||
   plan.view.previewDigest!==previewDigest||plan.view.draftId!==binding.draftId||!equal(plan.view.scope,binding.scope)||plan.view.draftRevision!==binding.draftRevision)fail('STALE_PREVIEW');
  await plan.authority?.verify();
  const e=await this.effect(binding,plan.view.change,previewId,plan.authority,plan.overallOwner);
  if(draftSignature({binding,change:plan.view.change,cell:e.cell,after:e.after,editor:e.editor,sourceBasis:e.sourceBasis})!==plan.identity)fail('STALE_PREVIEW');
  checkVisit();this.selected(binding,document);
  if(e.editor?.paragraphs.some(p=>p.participates&&p.state==='active'&&p.mapping?.fields.some(f=>f.decision==='choose'||f.decision==='blocked')))fail('CONTRIBUTION_CONFLICT');
  const changed=e.field==='locked'?!!e.cell.locked!==!!e.after:e.editor?!equal(currentEditor(e.d,e.scope),e.editor):e.cell.text!==e.after||!!e.cell.editor;
  const receipt:DraftReceipt={...binding,operationId,...(plan.view.change.kind==='undo'?{originalOperationId:plan.view.change.originalOperationId}:{}),kind:plan.view.change.kind==='undo'?'undo':'confirm',draftRevision:e.d.revision+(changed?1:0),changed};
  const writes:Writes=[...(overall?.writes(receipt)??[]),...(plan.authority?.guards??[]),...e.guards,this.guardDraft(e.d),{table:'meta',id:'p06:s1:used:'+previewId,update:r=>{
   checkVisit();plan.authority?.check();this.selected(binding,document);if(r||plan.expires<=Date.now()||this.previews.get(previewId)!==plan)fail('STALE_PREVIEW');return {id:'p06:s1:used:'+previewId,value:operationId};}}];
  if(changed){
   const cell={...e.cell,[e.field]:e.after,[e.field==='text'?'textOwner':'lockOwner']:operationId};
   if(e.field==='text'){if(e.editor){cell.editor=e.editor;delete cell.text;}else delete cell.editor;}
   const cells={...e.d.cells,[slot(e.scope)]:cell};
   if(e.restoredCell){if(e.restoredCell.present)cells[slot(e.scope)]=e.restoredCell.value;else delete cells[slot(e.scope)];}
   writes.push({table:'meta',value:{id:draftKey(e.d.id),value:{...e.d,revision:receipt.draftRevision,cells}}});
  }
  const result=await this.record({...(overall?{overallOwner:overall.owner,beforeCellPresent:Object.hasOwn(e.d.cells,slot(e.scope))}:{}),...(plan.authority?{adviceSessionId:plan.authority.sessionId,adviceGrantId:plan.authority.grantId}:{}),signature,receipt,field:e.field,before:e.cell,...((plan.view.change.kind==='paragraph'||plan.view.change.kind==='text'||plan.view.change.kind==='adopt')&&e.editor?{editorBefore:currentEditor(e.d,e.scope),editorAfter:e.editor}:{})},writes);
  if(plan.authority){plan.authority.committed?.(result);this.adviceReceipts.set(operationId,{document,authority:plan.authority});}
  this.previews.delete(previewId);return result;
 }
 async check(operationId:string,target?:DraftTarget,adviceSessionId?:string,grantId?:string){
  if(target)await this.sourceGuards(await this.row(target.draftId),scopeOf(target.scope),true);
  const unknown={state:'unknown' as const};
  const op=await this.operation(operationId);if(!op||adviceSessionId&&(adviceSessionId!==op.adviceSessionId||grantId!==op.adviceGrantId))return unknown;
  if(target?(op.receipt.draftId!==target.draftId||!equal(target.scope,op.receipt.scope)):op.receipt.kind!=='create')return unknown;
  try{return {state:'recorded' as const,receipt:await this.replay(op,op.signature)};}
  catch(error){if(!target&&error instanceof Error&&['DENIED','SCOPE_MISMATCH','SOURCE_STALE'].includes(error.message))return unknown;throw error;}
 }
 async reverse(binding:DraftBinding,operationId:string,document:string,jobs:JobManager,checkVisit=this.capture(document)){
  const signature=draftSignature({kind:'reverse',binding})!;const old=await this.operation(operationId);if(old)return this.replay(old,signature);
  checkVisit();const selection=this.selected(binding,document);
  const d=await this.row(binding.draftId),{guards}=await this.sourceGuards(d,scopeOf(binding.scope));id(operationId);
  if(binding.draftRevision!==d.revision)fail('STALE_DRAFT');if(!d.sourceId)fail('SOURCE_REQUIRED');
  const key=opKey(operationId);
  try{await jobs.create({kind:'reverse',sourceId:d.sourceId,forceNew:true,mode:'reference'},undefined,[...guards,this.guardDraft(d)],added=>{
   if(this.active.get(document)!==selection)fail('SCOPE_MISMATCH');const job=added[0];job.draftTarget={...binding};job.draftOperationId=operationId;
   const receipt:DraftReceipt={...binding,operationId,kind:'reverse',changed:false,jobId:job.id};
   return [{table:'meta',id:key,update:r=>{if(this.active.get(document)!==selection)fail('SCOPE_MISMATCH');if(r)fail('OPERATION_USED');return {id:key,value:{signature,receipt}};}}];
  });}catch(e){const prior=await this.operation(operationId);if(!prior)throw e;return this.replay(prior,signature);}
  const result=await this.operation(operationId);if(!result)fail('UNKNOWN');return result.receipt;
 }
}
