import type {AssetRelation,AssetRelationTask} from '../shared/asset-relations';
import {snapshotReferences} from '../shared/domain';
import type {AssetMeta,Creation,Snapshot} from '../shared/types';
import {categoryName} from '../shared/category-reverse-config';
import type {ClassifiedOutput} from './category-reverse-runtime';
import {canViewCategoryMaterialAsset,categoryCatalogPrefix,categoryMaterialAllows,type CategoryImageMeta,type CategoryMaterial} from './category-reverse-actions';
import type {Store} from './store';
import {hasStructurePrompt} from '../shared/structure-analysis';

const preparationLabels={reverse:'反推分析',white:'制作白模',sketch:'制作线稿',decompose:'拆解参考'};

function purposes(snapshot:Snapshot,id:string){
 const input=snapshot.inputs;
 const rows:{purpose:string;detail?:string}[]=[];
 if(input?.identity!==false){
  for(const identity of [snapshot.identity,...snapshot.additionalIdentities??[]]){
   if(identity?.referenceIds.includes(id))
    rows.push({purpose:identity.portraitAssetIds?.includes(id)||identity.portraitAssetId===id?'人物三视图':'人物原照',detail:identity.name});
  }
 }
 const modification=snapshot.modificationReferences?.find(row=>row.assetId===id);
 if(modification)rows.push({purpose:'修改参考图',detail:modification.instruction});
 for(const other of input?.otherReferences??[]){
  if(other.enabled&&other.assetIds.includes(id))rows.push({purpose:other.name+'参考'});
 }
 if(input?.white&&(input.whiteId===id||input.extraWhiteIds?.includes(id)))rows.push({purpose:'白模参考'});
 if(input?.sketch&&input.sketchId===id)rows.push({purpose:'线稿参考'});
 if(input?.depth&&input.depthId===id)rows.push({purpose:'深度图参考'});
 if(input?.decompose&&(input.decomposeId===id||input.extraDecomposeIds?.includes(id)))rows.push({purpose:'拆解参考'});
 if(snapshot.sourceId===id||input?.extraSourceIds?.includes(id)){
  if(snapshot.preparation)rows.push({purpose:preparationLabels[snapshot.preparation.kind]});
  else if(snapshot.operation==='edit')rows.push({purpose:'局部修改底图'});
  else if(input?input.source:snapshot.mode==='reference')rows.push({purpose:'样片参考'});
 }
 return rows.length?rows:[{purpose:'归档参考图'}];
}

async function readMaterials(db:Store){
 const opened=await db.open();
 return new Promise<{id:string;value:unknown}[]>((resolve,reject)=>{
  const request=opened.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound(categoryCatalogPrefix,categoryCatalogPrefix+'\uffff'));
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
 });
}

export async function readAssetRelations(db:Store,subjectId:unknown):Promise<AssetRelation[]>{
 if(typeof subjectId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(subjectId))throw Error('素材编号无效');
 const subject=await db.get('assets',subjectId);
 if(!subject||subject.deletedAt||!(await canViewCategoryMaterialAsset(db,subject)))throw Error('素材不可读取');
 const [creations,materials,jobs]=await Promise.all([
  db.all('creations'),readMaterials(db),db.all('jobs'),
 ]);
 const jobsById=new Set(jobs.map(job=>job.id));
 const relatedIds=new Map<string,Promise<AssetMeta|undefined>>();
 const byCreation=new Map<string,Creation>(creations.map(row=>[row.id,row]));
 const rows:AssetRelation[]=[];
 const seen=new Set<string>();
 async function add(id:string,record:Omit<AssetRelation,'related'>){
  if(id===subjectId)return;
  const key=JSON.stringify([id,record.direction,record.relation,record.purpose,record.detail]);
  if(seen.has(key))return;
  seen.add(key);
  let lookup=relatedIds.get(id);
  if(!lookup){
   lookup=db.get('assets',id).then(async asset=>asset&&!asset.deletedAt&&await canViewCategoryMaterialAsset(db,asset)?asset:undefined);
   relatedIds.set(id,lookup);
  }
  const asset=await lookup;
  if(asset)rows.push({related:{kind:'asset',id,title:asset.name},...record});
 }
 const edges:Promise<void>[]=[];
 for(const creation of creations){
  const refs=creation.actualReferenceIds??snapshotReferences(creation.snapshot);
  const evidence=creation.actualReferenceIds?'recorded':'archived';
  const relation=creation.snapshot.preparation?'preparation':'generation';
  const task:AssetRelationTask|undefined=jobsById.has(creation.jobId)?{
   kind:'job',id:creation.jobId,title:creation.snapshot.preparation?preparationLabels[creation.snapshot.preparation.kind]:
    creation.snapshot.operation==='edit'?'局部修改':'生成作品',
  }:undefined;
  const common={evidence,relation,occurredAt:creation.createdAt,task} as const;
  if(creation.assetId===subjectId){
   for(const id of new Set(refs))for(const usage of purposes(creation.snapshot,id))edges.push(add(id,{direction:'input',...common,...usage}));
  }else if(refs.includes(subjectId)){
   for(const usage of purposes(creation.snapshot,subjectId))edges.push(add(creation.assetId,{direction:'output',...common,...usage}));
  }
  const parent=creation.parentId&&byCreation.get(creation.parentId);
  if(parent&&(parent.assetId===subjectId||creation.assetId===subjectId)){
   const outgoing=parent.assetId===subjectId;
   edges.push(add(outgoing?creation.assetId:parent.assetId,{direction:outgoing?'output':'input',relation:'continuation',
    purpose:creation.snapshot.operation==='edit'?'局部修改':'继续创作',evidence:'recorded',occurredAt:creation.createdAt,task}));
  }
 }
 for(const row of materials){
  const material=row.value as CategoryMaterial;
  const output=material?.assetId;
  if(!material?.listed||(subjectId!==output&&subjectId!==material.sourceId))continue;
  const name=categoryName(material.categoryId);
  if(!name||!await categoryMaterialAllows(db,material,'localPreview'))continue;
  const storedOutput=(await db.get('meta','categoryReverse:v1:output:'+material.outputId))?.value as ClassifiedOutput|undefined;
  const batchId=storedOutput?.sourceId===material.sourceId&&storedOutput.childId?
   (await db.get('meta','categoryReverse:v1:child:'+storedOutput.childId))?.value:undefined;
  const task:AssetRelationTask|undefined=typeof batchId==='string'?{
   kind:'category',id:batchId,sourceId:material.sourceId,view:'category',title:'分类反推',outputId:material.outputId,
  }:undefined;
  const preset=material.preset;
  const purpose=material.categoryId==='decompose'?'元素拆解 · 拆解参考':preset?.usage==='analysis_only'?'分类反推 · '+name+' · 仅供分析':'分类反推 · '+name;
  const detail=preset?preset.name+' · '+preset.version:undefined;
  if(material.track==='text'&&subjectId===material.sourceId){
   rows.push({related:{kind:'categoryText',id:material.outputId,title:preset?.name??name+'文字结果',sourceId:material.sourceId,revision:material.outputRevision},
    direction:'output',relation:'classification',purpose,detail,evidence:'recorded',occurredAt:material.createdAt??subject.createdAt,task});
   continue;
  }
  if(!output)continue;
  const image=await db.get('assets',output) as CategoryImageMeta|undefined;
  if(!image||image.categoryReverseMaterial?.key!==row.id||image.deletedAt)continue;
  const outgoing=subjectId===material.sourceId;
  edges.push(add(outgoing?output:material.sourceId,{direction:outgoing?'output':'input',relation:'classification',
   purpose,detail,evidence:'recorded',occurredAt:image.createdAt,task}));
 }
 for(const job of jobs){
  if(job.snapshot.sourceId!==subjectId||job.status!=='done'||job.draftTarget||
     job.snapshot.reverseMode||!job.reversePrompt?.trim())continue;
  const structure=hasStructurePrompt(job);
  if(!structure&&job.kind!=='reverse'&&job.kind!=='quick')continue;
  const template=job.snapshot.reverseTemplate,title=structure?'画面结构分析':'整体反推提示词';
  rows.push({related:{kind:structure?'structureAnalysis':'reversePrompt',id:job.id,title,sourceId:subjectId},
   direction:'output',relation:structure?'structureAnalysis':'preparation',purpose:structure?'分析这张图的构图、光线与画面内容':'提取整图提示词',
   detail:template?template.name+' · v'+template.version:undefined,evidence:'recorded',occurredAt:job.updatedAt,
   task:{kind:'job',id:job.id,title}});
 }
 await Promise.all(edges);
 return rows.sort((a,b)=>b.occurredAt-a.occurredAt||a.related.id.localeCompare(b.related.id));
}
