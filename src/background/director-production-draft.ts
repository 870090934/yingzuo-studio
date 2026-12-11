import {draftSignature} from '../shared/draft-comparison';
import {normalizeGenerationInputs,otherReferenceName} from '../shared/preparation';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import {compileQuickCombination,mergeQuickCombination} from './professional-combo';
import {guardOrdinaryReferenceAssets} from './asset-access';
import {directorId,directorObject,directorText,type BusinessState} from './director-business';
import type {DirectorChange} from '../shared/director-chat';
import type {Store} from './store';

export async function prepareProductionDraft(store:Store,state:BusinessState,value:unknown){
 const changes=directorObject(value);
 if(Object.keys(changes).some(key=>!['prompt','append','presets','references','reuse'].includes(key)))
  throw Error('创作执行单包含未登记的变更');
 const draft=structuredClone(state.draft??{});
 const inputs=normalizeGenerationInputs(draft.inputs??state.prefs?.quick?.inputs,state.prefs?.quick?.mode);
 if(!draft.inputs&&!state.prefs?.quick?.characterId)inputs.identity=false;
 const differences:DirectorChange[]=[],guards:Parameters<Store['write']>[0]=[];
 if(changes.prompt!==undefined){
  const prompt=directorText(changes.prompt,12000);
  const next=changes.append===true?[draft.prompt,prompt].filter(Boolean).join('\n\n'):prompt;
  differences.push({id:'prompt',label:'创作提示词',before:draft.prompt??'',after:next});
  draft.prompt=next;
  draft.promptEdited=true;
  delete draft.promptSourceId;
  inputs.recipe=true;
  inputs.includePanelPrompt=true;
 }
 if(changes.presets!==undefined||changes.reuse!==undefined){
  if((draft.batch??state.prefs?.quick?.batch)==='series')throw Error('请在原配置器明确逐镜或全组的专业采用范围');
  if(changes.presets!==undefined&&!Array.isArray(changes.presets))throw Error('专业预设组合格式无效');
  const picks=(changes.presets as unknown[]??[]).map(value=>{
   const row=directorObject(value);
   return {library:{owner:directorId(row.owner),libraryVersion:directorText(row.libraryVersion),ownerRevision:row.ownerRevision},
    presetId:directorId(row.presetId)};
  });
  const reused=new Map<string,string>();
  if(changes.reuse!==undefined){
   const source=directorObject(changes.reuse),assetId=directorId(source.assetId),revision=directorId(source.revision);
   const asset=await store.get('assets',assetId),creation=asset?.creationId?await store.get('creations',asset.creationId):undefined;
   if(!asset||asset.deletedAt!==undefined||isClassifiedAsset(asset)||String(asset.createdAt)!==revision||
     !creation||creation.assetId!==assetId)throw Error('原作品或版本已变化');
   if(!Array.isArray(source.owners)||!source.owners.length)throw Error('请明确选择要复用的专业模块');
   const job=await store.get('jobs',creation.jobId);
   if(job?.status!=='done'||!job.resultIds.includes(assetId))throw Error('原作品缺少已完成的任务记录');
   for(const value of source.owners){
    const owner=directorId(value),origin=creation.snapshot.inputs?.parameters?.find(row=>row.id===owner)?.presetOrigin;
    if(!origin)throw Error('该作品没有这项可复用的版本化预设');
    const record=(await store.get('meta','parameter-library:'+owner))?.value as {version?:number}|undefined;
    picks.push({library:{owner,libraryVersion:origin.libraryVersion,ownerRevision:record?.version??0},presetId:origin.id});
    reused.set(owner,asset.name);
   }
   guards.push({table:'creations',id:creation.id,update:row=>{
    if(draftSignature(row)!==draftSignature(creation))throw Error('原作品的冻结配置已变化');
   }},...guardOrdinaryReferenceAssets([assetId]));
  }
  const result=await compileQuickCombination(store,picks);
  for(const block of result.blocks)differences.push({id:'preset:'+block.id,label:block.name+(reused.has(block.id)?' · 重新编译作品预设 '+reused.get(block.id):''),
   before:inputs.parameters?.find(row=>row.id===block.id)?.text??'',after:block.text});
  inputs.parameters=mergeQuickCombination(inputs.parameters,result.blocks);
  guards.push(...result.guards);
 }
 if(changes.references!==undefined){
  if(!Array.isArray(changes.references)||!changes.references.length||changes.references.length>12)
   throw Error('请选择 1–12 条明确用途的参考');
  const groups=structuredClone(inputs.otherReferences??[]),ids:string[]=[];
  for(const value of changes.references){
   const row=directorObject(value),id=directorId(row.id),revision=directorId(row.revision),name=otherReferenceName(directorText(row.purpose,24));
   const asset=await store.get('assets',id);
   if(!asset||asset.deletedAt!==undefined||isClassifiedAsset(asset)||String(asset.createdAt)!==revision)
    throw Error('参考素材不可发送或版本已变化');
   const group=groups.find(item=>item.name===name);
   if(group){
    if(!group.assetIds.includes(id))group.assetIds.push(id);
    group.enabled=true;
   }else groups.push({name,assetIds:[id],enabled:true});
   ids.push(id);
   differences.push({id:'reference:'+name+':'+id,label:name,after:asset.name});
  }
  inputs.otherReferences=groups;
  guards.push(...guardOrdinaryReferenceAssets([...new Set(ids)]));
 }
 if(!differences.length)throw Error('请填写这次要采用的改动');
 draft.inputs=normalizeGenerationInputs(inputs);
 return {draft,differences,guards,identity:draftSignature(draft)};
}
