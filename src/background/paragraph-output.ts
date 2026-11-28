import {makeSnapshot,makeStoryboardSnapshots} from '../shared/domain';
import {draftSignature} from '../shared/draft-comparison';
import {effectiveText,type ParagraphEditor} from '../shared/draft-paragraphs';
import {isSeries,type DraftScope} from '../shared/draft-target';
import {sha256} from '../shared/sha256';
import type {CreateRequest,GenerationInputs} from '../shared/types';
import {paragraphSourceRevision,type Ledger,type ParagraphOwner} from './look-draft';
import {prepareBudget} from './prompt-budget';
import type {Store} from './store';

// Read-only composition: reuse the original owner sections, snapshot compiler and local channel budget.
export async function compileParagraphOutput(db:Store,doc:ParagraphEditor,scope:DraftScope,sourceId:string|undefined,host:Ledger){
 const selected=scope.kind!=='localEdit'&&host.draft.sourceId===sourceId?host.draft.inputs:undefined;
 const panel={...doc,paragraphs:doc.paragraphs.filter(p=>p.source.kind!=='professional')};
 const allowed=selected?.recipe!==false&&(!selected?.generationRecipeId||selected.includePanelPrompt===true);
 if(doc.mode==='fullText'&&allowed&&doc.participates&&!doc.clearIntent){
  effectiveText(doc);
  if(doc.paragraphs.some(p=>p.source.kind==='professional'))throw Error('UNMAPPED_FULL_TEXT');
 }
 const text=allowed?effectiveText(panel):'';
 const parameters=[];
 for(const block of selected?.parameters??[]){
  const p=doc.paragraphs.find(p=>p.source.kind==='professional'&&p.source.contributionKey===block.id);
  if(p&&(p.state!=='active'||!p.participates||doc.clearIntent))continue;
  if(p?.source.kind==='professional'){
   const version=await sha256(new TextEncoder().encode(draftSignature(block)!));
   if(p.source.generation===undefined||p.source.generation!==paragraphSourceRevision(host,block.id as ParagraphOwner))throw Error('SOURCE_STALE');
   if(version!==p.source.version||p.currentText!==block.text)throw Error('SOURCE_UNMAPPED');
  }
  parameters.push(block);
 }
 for(const p of doc.paragraphs){
  if(!doc.clearIntent&&p.participates&&p.state!=='removed'&&p.source.kind==='professional'&&!parameters.some(b=>b.id===('contributionKey' in p.source?p.source.contributionKey:undefined)))throw Error('SOURCE_UNMAPPED');
 }
 const inputs:GenerationInputs={recipe:!!(text||selected?.recipe&&selected.generationRecipeId),identity:false,source:!!sourceId&&!!selected?.source,decompose:false,white:false,
  generationRecipeId:selected?.recipe?selected.generationRecipeId:undefined,includePanelPrompt:!!text,useExtraPrompt:selected?.useExtraPrompt,parameters};
 const request:CreateRequest={kind:'generate',sourceId,mode:inputs.source?'reference':'prompt',prompt:text,inputs,count:1,modifications:'',preserveFrom:{identity:[],reference:[]}};
 if(isSeries(scope)){request.batch='series';request.storyboard=host.draft.storyboard;if(scope.kind==='seriesShot')request.storyboardShotIds=[scope.shotId];}
 if(scope.kind==='localEdit'){request.operation='edit';request.parentCreationId=scope.creationId;request.modifications=text;request.mode='reference';}
 const [templates,creations]=await Promise.all([db.all('templates'),db.all('creations')]);
 const snapshots=request.storyboard?makeStoryboardSnapshots(request,[],templates,host.prefs,creations,true):[makeSnapshot(request,[],templates,host.prefs,creations,{budgetPreview:true})];
 const outputs=await Promise.all(snapshots.map(async snapshot=>{
  const result=await prepareBudget(db,snapshot,{});
  return {compiled:result.prompt,budget:result.report};
 }));
 return {text,participates:doc.participates,compiled:outputs.map(o=>o.compiled).join('\n\n'),outputs};
}
