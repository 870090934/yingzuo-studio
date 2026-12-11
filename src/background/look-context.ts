import type {Store} from './store';
import {preferencesWithDefaults} from './preferences';
import {hasLocalAdoption} from './color-studio';
import {sourcePalette} from './palette';
import {makeSnapshot, identitySnapshot, snapshotReferences} from '../shared/domain';
import {normalizeGenerationInputs,selectedOtherReferences} from '../shared/preparation';
import type {Context, Reason, Slot} from '../shared/portrait-look';
import type {CreateRequest, Preferences, WorkbenchDraft, Snapshot, GenerationInputs, ModificationReference} from '../shared/types';
import type {SavedParameters} from '../shared/parameter-catalog';
import {catalog, digest, owners, readOwners} from './look-owners';

const workerSession=crypto.randomUUID();
function referencePlan(inputs:GenerationInputs,source:string|undefined,identity:string[],modifications:ModificationReference[]){
 const plan:{id:string;role:Slot['role'];purposes:string[]}[]=[];
 function append(role:Slot['role'],ids:string[],purposes:string[]){for(const id of ids)plan.push({id,role,purposes});}
 if(inputs.source&&source)append('source',[source,...(inputs.extraSourceIds??[]).filter(id=>id!==source)],['画面参考']);
 if(inputs.decompose&&inputs.decomposeId)append('decompose',[inputs.decomposeId,...(inputs.extraDecomposeIds??[]).filter(id=>id!==inputs.decomposeId)],['服装','发型','妆容','装饰','材质']);
 if(inputs.white&&inputs.whiteId)append('white',[inputs.whiteId,...(inputs.extraWhiteIds??[]).filter(id=>id!==inputs.whiteId)],['姿势','身体布局','场景','构图','服装','光照']);
 if(inputs.sketch&&inputs.sketchId)append('sketch',[inputs.sketchId],['姿态','取景','比例','遮挡','接触点']);
 if(inputs.depth&&inputs.depthId)append('depth',[inputs.depthId],['空间层次','透视','前后遮挡']);
 append('identity',identity,['面部身份']);
 for(const group of selectedOtherReferences(inputs))append('other',group.assetIds,[group.name]);
 for(const id of new Set(modifications.map(r=>r.assetId)))append('modification',[id],[modifications.find(r=>r.assetId===id)!.instruction]);
 return plan;
}

export async function readLookContext(db:Store, storage:{get(keys:string[]):Promise<Record<string,unknown>>}, identity?:{creationKey:string;revision:number}, intent?:CreateRequest){
 const [local,templates,libraries]=await Promise.all([
  storage.get(['draft','prefs','colorRevision']), db.all('templates'),
  readOwners(async id=>(await db.get('meta','parameter-library:'+id))?.value as SavedParameters|undefined)
 ]);
 const draft=(local.draft??{}) as WorkbenchDraft, prefs=preferencesWithDefaults(local.prefs as Partial<Preferences>);
 const q=prefs.quick, inputs=normalizeGenerationInputs(draft.inputs??q.inputs,q.mode);
 const card=q.characterId?await db.get('cards',q.characterId):undefined;
 const cardRef=card&&!card.deletedAt&&inputs.identity?{id:card.id,revision:String(card.updatedAt)}:null;
 const creationKey=identity?.creationKey??workerSession+'/'+await digest([cardRef,draft.sourceId??null]);
 const draftRevision=identity?String(identity.revision):await digest([draft,local.colorRevision,q]);
 const context:Context={workspaceId:'local',creationKey,name:'当前工作台草稿',draftRevision,basis:'',
  shot:{id:creationKey+'/single',revision:draftRevision},person:null,references:[],
  locks:owners.flatMap(o=>libraries[o].locks.map(v=>o+'/'+v)),
  protections:[...((intent?.preserveFrom??q.preserveFrom)?.identity??[]).map(key=>({target:'subject',key,description:key})),
   ...((intent?.preserveFrom??q.preserveFrom)?.reference??[]).map(key=>({target:'reference',key,description:key}))],
  owners:owners.map(o=>libraries[o].ref),authority:'current',capabilities:owners};
 let stopReason:Reason|undefined, snapshot:Snapshot|undefined, identityIds:string[]=[];
 try{
  if(card&&cardRef){
   const identity=identitySnapshot(card);identityIds=identity.referenceIds;
   context.person={id:card.id,card:cardRef,displayName:card.name,confirmedVersionId:identity.versionId,identityScope:'face-structure'};
  }
  if(!context.person||!card||inputs.additionalCardIds?.some(id=>id!==card.id)||(intent?.count??q.count)!==1||(intent?.batch??q.batch)==='series')
   throw Error('首期需要已选一位人物、一个镜头及普通单张生成');
  // Use the actual task compiler with just the allowed identity projection; never edit the card.
  snapshot=makeSnapshot(intent??{kind:'generate',sourceId:draft.sourceId,prompt:draft.prompt??'',inputs,characterId:card.id,
   provider:q.provider,mode:q.mode,ratio:q.ratio,count:q.count,batch:q.batch,variables:q.variables},[{...card,description:''}],templates,prefs,[]);
  if(snapshot.inputs?.usePalette&&snapshot.sourceId)snapshot.palette=await sourcePalette(db,snapshot.sourceId);
  const palette=snapshot.inputs?.parameters?.find(b=>b.id==='photographic_color')?.adoptedPalette;
  if(palette&&!await hasLocalAdoption(db,palette))throw Error('当前草稿的已采用色板版本失效，请在摄影色彩中重建');
 }catch(e){stopReason={code:'SCOPE_UNSUPPORTED',message:(e as Error).message,keys:[]};}
 const plan=referencePlan(snapshot?.inputs??inputs,draft.sourceId,identityIds,(snapshot?snapshot.modificationReferences:q.modificationReferences)??[]);
 context.references=await Promise.all(plan.map(async({id,role,purposes},index)=>{
  const asset=await db.get('assets',id);
  return {index:index+1,asset:{id,revision:asset?String(asset.createdAt):''},role,channel:snapshot?.provider??q.provider??'codex',
   purposes,...(role==='identity'?{personId:card!.id}:{}),available:!!asset&&!asset.deletedAt};
 }));
 if(snapshot&&JSON.stringify(snapshotReferences(snapshot))!==JSON.stringify(plan.map(p=>p.id)))
  stopReason={code:'REBUILD_OWNER',message:'参考用途清单与实际任务编译结果不一致',keys:[]};
 if(context.references.some(r=>!r.available))stopReason??={code:'SCOPE_UNSUPPORTED',message:'已选参考图不可用，请重新选择',keys:[]};
 context.basis=await digest([context,snapshot,stopReason]);
 return {context,snapshot,libraries,entries:catalog(libraries),stopReason,defaultRatio:intent?.ratio??q.ratio};
}
export type LookHost=Awaited<ReturnType<typeof readLookContext>>;
