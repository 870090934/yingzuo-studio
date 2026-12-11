import {replaceProfessionalLeaf} from './p06-professional';
import {sourceProjection} from './p06-source-projection';
import {recipeContribution,recipeForEmission} from './p06-recipe-source';
import {makeSnapshot,makeStoryboardSnapshots,snapshotReferences} from '../shared/domain';
import {readStoryboardPlan,storyboardInputs} from '../shared/storyboard';
import {effectivePreserveSelection,emptyPreserveSelection} from '../shared/requirements';
import {canViewCategoryMaterialAsset} from './category-reverse-actions';
import {draftSignature} from '../shared/draft-comparison';
import {effectiveText,type ParagraphEditor} from '../shared/draft-paragraphs';
import {isSeries,type DraftScope} from '../shared/draft-target';
import {sha256} from '../shared/sha256';
import type {CreateRequest,GenerationInputs,Snapshot} from '../shared/types';
import {paragraphSourceRevision,type Ledger,type ParagraphOwner} from './look-draft';
import {prepareBudget} from './prompt-budget';
import {freezeAutomaticReferenceRatio} from './reference-ratio';
import type {SavedParameters} from '../shared/parameter-catalog';
import type {Store} from './store';

export interface ExecutionCapture {
 controls:Pick<CreateRequest,'provider'|'ratio'|'count'|'variables'|'evolink'|'modificationReferences'>;
 capture(request:CreateRequest,snapshots:Snapshot[],guards:Parameters<Store['write']>[0]):void;
}
// Read-only composition: reuse the original owner sections, snapshot compiler and local channel budget.
export async function compileParagraphOutput(db:Store,doc:ParagraphEditor,scope:DraftScope,sourceId:string|undefined,host:Ledger,draftId:string,execution?:ExecutionCapture){
 const guards:Parameters<Store['write']>[0]=[];
 const baseInputs=scope.kind!=='localEdit'&&host.draft.sourceId===sourceId?host.draft.inputs:undefined;
 const shot=scope.kind==='seriesShot'?readStoryboardPlan(host.draft.storyboard).shots.find(s=>s.id===scope.shotId):undefined;
 const selected=baseInputs&&shot?storyboardInputs(baseInputs,shot):baseInputs;
 const omittedIds=new Set(baseInputs?.parameters?.filter(b=>!selected?.parameters?.some(active=>active.id===b.id)).map(b=>b.id));
 const panel={...doc,paragraphs:doc.paragraphs.filter(p=>p.source.kind!=='professional'&&p.source.kind!=='recipe')};
 const [templates,creations,cards]=await Promise.all([db.all('templates'),db.all('creations'),selected?.identity?db.all('cards'):[]]);
 let recipeId=selected?.recipe?selected.generationRecipeId:undefined;
 const recipeTemplate=recipeId?templates.find(t=>t.id===recipeId):undefined;
 const recipeRows=doc.paragraphs.filter(p=>p.source.kind==='recipe');
 for(const row of recipeRows){
  if(row.source.kind!=='recipe')continue;
  const active=row.state==='active'&&row.participates&&!doc.clearIntent&&doc.participates;
  if(!active){
   if(row.source.contributionKey===recipeId)recipeId=undefined;
   continue;
  }
  if(!selected?.recipe)continue;
  const live=await recipeContribution(host,recipeTemplate);
  if(!live||draftSignature(live.source)!==draftSignature(row.source))throw Error('SOURCE_STALE');
  if(row.currentText!==live.text)throw Error('SOURCE_UNMAPPED');
 }
 if(recipeId){
  // Exact adoption binds the workbench immediately, including drafts without a materialized recipe paragraph.
  await recipeContribution(host,recipeTemplate);
 }
 if(doc.paragraphs.some(p=>p.participates&&p.state==='active'&&p.mapping?.fields.some(f=>f.decision==='choose'||f.decision==='blocked')))throw Error('CONTRIBUTION_CONFLICT');
 const allowed=selected?.recipe!==false&&(!selected?.generationRecipeId||selected.includePanelPrompt===true);
 if(doc.mode==='fullText'&&allowed&&doc.participates&&!doc.clearIntent){
  effectiveText(doc);
  if(doc.paragraphs.some(p=>p.source.kind==='professional'||p.source.kind==='recipe'))throw Error('UNMAPPED_FULL_TEXT');
 }
 const text=allowed?effectiveText(panel):'';
 const parameters=[];
 for(const block of selected?.parameters??[]){
  const p=doc.paragraphs.find(p=>p.source.kind==='professional'&&p.source.contributionKey===block.id);
  if(p&&(p.state!=='active'||!p.participates||doc.clearIntent))continue;
  if(p?.source.kind==='professional'){
   const version=await sha256(new TextEncoder().encode(draftSignature(block)!));
   if(p.source.generation===undefined||p.source.generation!==paragraphSourceRevision(host,block.id as ParagraphOwner))throw Error('SOURCE_STALE');
   if(p.mapping){
    const projection=await sourceProjection(db,host,{draftId,scope},block,guards);
    if(draftSignature(projection)!==draftSignature(p.mapping))throw Error('SOURCE_STALE');
   }
   if(version!==p.source.version)throw Error('SOURCE_STALE');
   if(p.currentText!==block.text){
    const saved=(await db.get('meta','parameter-library:'+block.id))?.value as SavedParameters|undefined;
    const replacement=p.manuallyEdited&&p.mapping?replaceProfessionalLeaf(block,p.currentText,scope,saved):undefined;
    if(!replacement)throw Error('SOURCE_UNMAPPED');
    parameters.push({...block,text:replacement});continue;
   }
  }
  parameters.push(block);
 }
 for(const p of doc.paragraphs){
  if(!doc.clearIntent&&p.participates&&p.state!=='removed'&&p.source.kind==='professional'&&!omittedIds.has(p.source.contributionKey)&&!parameters.some(b=>b.id===('contributionKey' in p.source?p.source.contributionKey:undefined)))throw Error('SOURCE_UNMAPPED');
 }
 const inputs:GenerationInputs={identity:false,decompose:false,white:false,...selected,recipe:!!(text||recipeId),source:!!sourceId&&!!selected?.source,
  generationRecipeId:recipeId,includePanelPrompt:!!text,parameters};
 const preserveFrom=selected?effectivePreserveSelection(host.prefs.quick.preserveFrom??emptyPreserveSelection(),inputs.identity):emptyPreserveSelection();
 const request:CreateRequest={kind:'generate',sourceId,mode:inputs.source?'reference':'prompt',prompt:text,inputs,count:1,modifications:'',preserveFrom};
 if(execution){
  const q=host.prefs.quick;
  Object.assign(request,{provider:q.provider??'codex',ratio:q.ratio,count:q.count,variables:q.variables,
   characterId:q.characterId,reverseTemplateId:q.reverseTemplateId,batch:'variants',modificationReferences:[]},execution.controls);
 }
 if(isSeries(scope)){request.batch='series';request.storyboard=host.draft.storyboard;if(scope.kind==='seriesShot')request.storyboardShotIds=[scope.shotId];}
 if(scope.kind==='localEdit'){request.operation='edit';request.parentCreationId=scope.creationId;request.modifications=text;request.mode='reference';}
 const excluded=new Set(doc.paragraphs.flatMap(p=>p.source.kind==='professional'&&(p.state!=='active'||!p.participates||doc.clearIntent)?[p.source.contributionKey]:[]));
 const boundRecipe=!!recipeId;
 const effectiveTemplate=boundRecipe&&recipeTemplate?recipeForEmission(recipeTemplate,selected?.parameters??[],excluded):recipeTemplate;
 const effectiveTemplates=templates.map(t=>t===recipeTemplate&&effectiveTemplate?effectiveTemplate:t);
 const snapshots=request.storyboard?makeStoryboardSnapshots(request,cards,effectiveTemplates,host.prefs,creations,true):[makeSnapshot(request,cards,effectiveTemplates,host.prefs,creations,{budgetPreview:true})];
 const outputs=await Promise.all(snapshots.map(async snapshot=>{
  if(boundRecipe&&effectiveTemplate?.instruction.trim()&&text&&snapshot.panelPrompt&&snapshot.generationRecipe)
   snapshot.independentPanelText=true;
  const visible=async()=>{for(const id of snapshotReferences(snapshot)){
   const asset=await db.get('assets',id);
   if(!asset||asset.deletedAt||!await canViewCategoryMaterialAsset(db,asset))throw Error('DENIED');
  }};
  // A pipeline can replace its first image after this draft preview. Keep the captured policy until its slots are ready.
  const preview=execution?{...snapshot}:snapshot;
  await visible();await freezeAutomaticReferenceRatio(db,preview);const result=await prepareBudget(db,preview,{});await visible();
  return {compiled:result.prompt,budget:result.report};
 }));
 for(const guard of guards){
  if(guard.table==='meta'&&guard.id&&guard.update)guard.update(await db.get('meta',guard.id));
 }
 for(const card of cards.filter(c=>c.id===host.prefs.quick.characterId||inputs.additionalCardIds?.includes(c.id))){
  if(draftSignature(await db.get('cards',card.id))!==draftSignature(card))throw Error('SOURCE_STALE');
 }
 if((recipeRows.length||host.adoptedRecipe)&&recipeTemplate&&draftSignature(await db.get('templates',recipeTemplate.id))!==draftSignature(recipeTemplate))throw Error('SOURCE_STALE');
 if(execution)execution.capture(request,snapshots,guards);
 return {text,participates:doc.participates,compiled:outputs.map(o=>o.compiled).join('\n\n'),outputs};
}
