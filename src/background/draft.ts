import {draftSignature} from '../shared/draft-comparison';
import {parseVisualResult} from '../shared/visual-analysis';
import type {Job,WorkbenchDraft as Draft} from '../shared/types';
import {normalizeGenerationInputs,normalizeOutputs,normalizePreparationJobs} from '../shared/preparation';
type StorageArea={get:(key:string)=>Promise<Record<string,any>>;set:(value:Record<string,unknown>)=>Promise<unknown>};
const normalize=(d:Draft|undefined):Draft=>({sourceId:typeof d?.sourceId==='string'&&d.sourceId?d.sourceId:undefined,prompt:typeof d?.prompt==='string'?d.prompt.slice(0,48000):undefined,...(typeof d?.promptSourceId==='string'&&d.promptSourceId?{promptSourceId:d.promptSourceId}:{}),...(d?.inputs===undefined?{}:{inputs:normalizeGenerationInputs(d.inputs)}),...(d?.outputs===undefined?{}:{outputs:normalizeOutputs(d.outputs)}),...(d?.preparationJobs===undefined?{}:{preparationJobs:normalizePreparationJobs(d.preparationJobs)})});
export class DraftStore{
 private pending:Promise<unknown>=Promise.resolve();
 constructor(private storage:StorageArea){}
 save(value:Draft,expected?:Draft):Promise<{saved:boolean;draft:Draft}>{
  const run=this.pending.then(async()=>{
   const current=normalize((await this.storage.get('draft')).draft),next=normalize(value);
   if(draftSignature(current)===draftSignature(next))return {saved:true,draft:current};
   if(expected!==undefined){const base=normalize(expected);if((current.sourceId??'')!==(base.sourceId??'')||(current.prompt??'')!==(base.prompt??'')||(current.promptSourceId??'')!==(base.promptSourceId??'')||draftSignature(current.inputs)!==draftSignature(base.inputs)||draftSignature(current.outputs)!==draftSignature(base.outputs)||draftSignature(current.preparationJobs)!==draftSignature(base.preparationJobs))return {saved:false,draft:current};}
   const sourceChanged=current.sourceId!==next.sourceId;
   if(!sourceChanged&&Object.keys(value).every(key=>key==='sourceId'))return {saved:true,draft:current};
   if(value.prompt===undefined&&(!sourceChanged||!current.promptSourceId)){next.prompt=current.prompt;next.promptSourceId=current.promptSourceId;}
   if(next.promptSourceId&&next.promptSourceId!==next.sourceId){delete next.prompt;delete next.promptSourceId;}
   if(sourceChanged){
    delete next.preparationJobs;
    const extras=next.inputs?.extraSourceIds;
    next.inputs??=current.inputs;if(next.inputs&&!extras)delete next.inputs.extraSourceIds;next.outputs??=current.outputs;
    if(next.inputs){delete next.inputs.extraDecomposeIds;delete next.inputs.extraWhiteIds;delete next.inputs.decomposeId;delete next.inputs.whiteId;delete next.inputs.sketchId;delete next.inputs.sketch;next.inputs.decompose=false;next.inputs.white=false;}
   }
   await this.storage.set({draft:next});return {saved:true,draft:next};
  });this.pending=run.catch(()=>{});return run;
 }
 async bindPreparationJobs(sourceId:string,jobs:Pick<Job,'id'|'kind'|'snapshot'>[],expected:Draft):Promise<boolean>{
  if(expected.sourceId!==sourceId)return false;
  const preparationJobs={...normalizePreparationJobs(expected.preparationJobs)};let matched=false;
  for(const job of jobs)if((job.kind==='decompose'||job.kind==='white'||job.kind==='sketch')&&job.snapshot.sourceId===sourceId){preparationJobs[job.kind]=job.id;matched=true;}
  if(!matched)return false;
  return (await this.save({...expected,preparationJobs},expected)).saved;
 }
}

export async function recoverVisualResults(db:import('./store').Store,drafts:DraftStore,current?:Draft){
 const updates=[];
 for(const job of await db.all('jobs')){
  if(!job.reversePrompt||job.analysis)continue;
  const original=job.reversePrompt,result=parseVisualResult(original);
  if(!result)continue;
  updates.push({table:'jobs' as const,id:job.id,update:(record:Job|undefined)=>
   record?.reversePrompt===original&&!record.analysis?{...record,reversePrompt:result.prompt,analysis:result.analysis}:undefined});
  if(current&&current.sourceId===job.snapshot.sourceId&&current.prompt===original)
   await drafts.save({...current,prompt:result.prompt},current);
 }
 await db.write(updates);
}
