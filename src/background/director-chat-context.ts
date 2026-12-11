import {identitySnapshot} from '../shared/domain';
import {draftSignature} from '../shared/draft-comparison';
import {normalizeGenerationInputs} from '../shared/preparation';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import type {DirectorChatBinding,DirectorChatReference,DirectorChatStart} from '../shared/director-chat';
import type {AssetMeta,CharacterCard,Preferences,Template,WorkbenchDraft} from '../shared/types';
import type {Store} from './store';
import {allowsAgentAssetMetadata} from './asset-access';
import {isQuickRecipeKind,quickRecipeLabels} from '../shared/quick-recipes';

export type DirectorChatContext=Awaited<ReturnType<typeof readDirectorChatContext>>;
type Entry=DirectorChatReference&{detail?:string};
type LocalState={draft?:WorkbenchDraft;prefs?:Preferences};
const encoder=new TextEncoder();
export const chatBindingKey=({kind,id}:Pick<DirectorChatBinding,'kind'|'id'>)=>JSON.stringify([kind,id]);

async function digest(value:unknown){
 const hash=await crypto.subtle.digest('SHA-256',encoder.encode(draftSignature(value)??''));
 return Array.from(new Uint8Array(hash).slice(0,16),n=>n.toString(16).padStart(2,'0')).join('');
}
export function directorChatAsset(asset:AssetMeta):DirectorChatReference{
 return {kind:'asset',id:asset.id,revision:String(asset.createdAt),name:asset.name,
  description:[asset.kind==='result'?'作品':asset.kind==='portrait'?'人物三视图':'图片素材',
   asset.collection,asset.width+'×'+asset.height].filter(Boolean).join(' · '),
  canAttach:!isClassifiedAsset(asset)};
}
function cardEntry(card:CharacterCard):Entry{
 return {kind:'card',id:card.id,revision:String(card.updatedAt),name:card.name,description:'人物卡',detail:card.description};
}
export function templateEntry(template:Template):Entry{
 const module=isQuickRecipeKind(template.kind)?'快速配置 · '+quickRecipeLabels[template.kind]:'继续创作';
 return {kind:'template',id:template.id,revision:String(template.version),name:template.name,
  description:module+' · v'+template.version,detail:template.instruction};
}

export async function readDirectorChatContext(db:Store,{draft={},prefs}:LocalState,query?:string,options?:{selectedOnly?:boolean;references?:readonly DirectorChatBinding[];view?:DirectorChatStart['view']}){
 const quick=prefs?.quick,inputs=normalizeGenerationInputs(draft.inputs??quick?.inputs,quick?.mode);
 const adopted=new Map<string,Entry>(),directory=new Map<string,Entry>();
 function add(entry:Entry,active=false){
  const key=chatBindingKey(entry);
  if(active)adopted.set(key,entry);
  directory.set(key,entry);
 }
 const selectedImages=new Map<string,string[]>(),visibleImages=new Map<string,string[]>();
 const select=(id:string|undefined,use:string)=>{
  if(!id)return;
  const roles=selectedImages.get(id)??[];
  if(!roles.includes(use))selectedImages.set(id,[...roles,use]);
 };
 const slot=(id:string|undefined,use:string,checked:boolean)=>{
  if(!id)return;
  const roles=visibleImages.get(id)??[];
  if(!roles.includes(use))visibleImages.set(id,[...roles,use]);
  if(checked)select(id,use);
 };
 slot(draft.sourceId,'主样片',inputs.source);
 for(const id of inputs.extraSourceIds??[])slot(id,'附加样片',inputs.source);
 for(const group of inputs.otherReferences??[])for(const id of group.assetIds)slot(id,group.name,group.enabled);
 for(const [enabled,ids,use] of [
  [inputs.white,[inputs.whiteId,...inputs.extraWhiteIds??[]],'白模参考'],
  [inputs.sketch,[inputs.sketchId],'线稿参考'],
  [inputs.depth,[inputs.depthId],'深度图参考'],
  [inputs.decompose,[inputs.decomposeId,...inputs.extraDecomposeIds??[]],'拆解参考'],
 ] as const)for(const id of ids)slot(id,use,enabled===true);
 for(const ref of quick?.modificationReferences??[])select(ref.assetId,'修改参考 '+ref.instruction);
 const cardIds=new Set([quick?.characterId,...inputs.additionalCardIds??[]]);
 const activeTemplateIds=new Set([inputs.recipe?inputs.generationRecipeId:undefined,inputs.bodyTemplateId,quick?.reverseTemplateId]);
 const asked=(kind:string)=>(options?.references??[]).filter(row=>row.kind===kind).map(row=>row.id);
 const [cards,templates]=await Promise.all(options?.selectedOnly?[
  Promise.all([...new Set([...cardIds,...asked('card')])].filter((id):id is string=>!!id).map(id=>db.get('cards',id))).then(rows=>rows.filter(row=>!!row)),
  Promise.all([...new Set([...activeTemplateIds,...asked('template')])].filter((id):id is string=>!!id).map(id=>db.get('templates',id))).then(rows=>rows.filter(row=>!!row)),
 ]:[db.all('cards'),db.all('templates')]);
 for(const card of cards)if(card.deletedAt===undefined){
  const active=cardIds.has(card.id);
  add(cardEntry(card),active);
  if(active)try{
   for(const id of identitySnapshot(card).referenceIds)slot(id,'人物参考 · '+card.name,inputs.identity);
  }catch{/* Invalid selections do not expose unselected identity photos. */}
 }
 for(const template of templates)if(template.deletedAt===undefined)add(templateEntry(template),activeTemplateIds.has(template.id));
 for(const block of inputs.parameters??[])add({kind:'professional',id:block.id,revision:await digest(block),name:block.name,
  description:['专业配置',block.presetOrigin?.name,block.presetOrigin?.id].filter(Boolean).join(' · '),detail:block.text},true);
 if(draft.prompt?.trim())add({kind:'draft',id:'current',revision:await digest([draft.sourceId,draft.prompt]),name:'当前提示词',
  description:'工作台正文',detail:draft.prompt},true);
 const assets=options?.selectedOnly?(await Promise.all([...new Set([...visibleImages.keys(),...selectedImages.keys(),
   ...asked('asset'),...options.view?.assetId?[options.view.assetId]:[]])].map(id=>db.get('assets',id)))).filter(row=>!!row):await db.all('assets');
 for(const asset of assets){
  if(asset.deletedAt!==undefined||asset.directorDraftImage&&!visibleImages.has(asset.id)&&!asked('asset').includes(asset.id))continue;
  const focused=asset.id===options?.view?.assetId;
  const roles=[...new Set([...visibleImages.get(asset.id)??[],...selectedImages.get(asset.id)??[],...focused?['当前查看']:[]])];
  if(isClassifiedAsset(asset)&&(!roles.length||!await allowsAgentAssetMetadata(db,asset,'inspect')))continue;
  const entry=directorChatAsset(asset);
  add({...entry,...(roles.length?{description:roles.join(' / ')+' · '+entry.description,roles,
   selected:selectedImages.has(asset.id),focused}:{})},roles.length>0);
 }
 const term=query?.trim().toLocaleLowerCase();
 return {adopted:[...adopted.values()],directory,
  matches:[...adopted.values(),...[...directory].filter(([key])=>!adopted.has(key)).map(([,entry])=>entry)]
   .filter(entry=>!term||[entry.name,entry.description,entry.id].some(text=>text.toLocaleLowerCase().includes(term))).slice(0,30)};
}

export function publicChatReference({detail:_,...reference}:Entry):DirectorChatReference{return reference;}

export async function readDirectorChatDetail(db:Store,entry:Entry){
 if(entry.detail!==undefined)return entry.detail;
 if(entry.kind!=='asset')return undefined;
 const asset=await db.get('assets',entry.id);
 if(!asset?.creationId||asset.deletedAt!==undefined||String(asset.createdAt)!==entry.revision||isClassifiedAsset(asset))return undefined;
 const creation=await db.get('creations',asset.creationId);
 if(creation?.assetId!==asset.id)return undefined;
 const snapshot=creation.snapshot;
 return JSON.stringify({状态:'作品冻结归档',作品ID:creation.id,任务ID:creation.jobId,冻结时间:creation.createdAt,
  实际发送正文:creation.effectivePrompt??'未知',归档创作正文:creation.prompt,冻结提示词:snapshot?.prompt,
  冻结专业配置:snapshot?.inputs?.parameters?.map(block=>({名称:block.name,方案:block.presetOrigin,正文:block.text})),
  冻结执行:snapshot?{通道:snapshot.provider,画幅:snapshot.ratio,批次:snapshot.batch,分镜:snapshot.storyboard,
    人物:snapshot.identity?{名称:snapshot.identity.name,版本:snapshot.identity.versionId}:undefined,保留:snapshot.preserveFrom}:undefined,
  归档选图:creation.actualReferenceIds??'未知',逐图发送证据:'未知'});
}
