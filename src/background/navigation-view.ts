import {referenceCollectionIndex,projectAssetCollections} from '../shared/asset-collections';
import {categoryReferenceLibraries} from '../shared/category-reverse-config';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import {ACTIVE_STATUSES,identitySnapshot} from '../shared/domain';
import {referenceAssetLibraries} from '../shared/preparation';
import {jobProgress,jobStatusNames} from '../shared/progress';
import {compareQueueJobs} from '../shared/queue';
import {referenceInputs,referenceIdsForSlot,referenceSlots} from '../shared/workbench-reference';
import type {AppState,AssetMeta,CharacterCard,Creation,Job} from '../shared/types';
import {readCategoryAssetAccess,isCategoryReferenceOnly} from './category-reverse-actions';
import type {Store} from './store';

const routes=['workbench','series','assets','people','recipes','references','professional','status'] as const;
type NavigationRoute=typeof routes[number];
type NavigationContext=Pick<AppState,'draft'|'prefs'|'referenceDraftVersion'|'lookGeneration'>;
export const isNavigationRoute=(route:unknown):route is NavigationRoute=>routes.some(value=>value===route);

export async function visibleWorkbenchAssets(db:Store,assets:AssetMeta[]){
  const decisions=await Promise.all(assets.filter(isClassifiedAsset).map(async row=>{
    const access=isCategoryReferenceOnly(row)?undefined:await readCategoryAssetAccess(db,row);
    return [row.id,access?{referenceCollection:access.referenceCollection}:undefined] as const;
  }));
  const restricted=new Map(decisions);
  return assets.flatMap(row=>{
    if(row.directorDraftImage)return [];
    if(!restricted.has(row.id))return [row];
    const access=restricted.get(row.id);
    return access?[{...row,classifiedReferenceCollection:access.referenceCollection}]:[];
  });
}

function creationIndex(rows:Creation[]){
  const editable=new Set<string>();
  const preparations=new Map<string,NonNullable<Creation['snapshot']['preparation']>['kind']>();
  const gallery:{assetId:string;createdAt:number;planId?:string}[]=[];
  for(const row of rows){
    if(!row.snapshot)continue;
    editable.add(row.id+'|'+row.assetId);
    if(row.snapshot.preparation)preparations.set(row.assetId,row.snapshot.preparation.kind);
    else gallery.push({assetId:row.assetId,createdAt:row.createdAt,planId:row.snapshot.storyboard?.planId});
  }
  gallery.sort((a,b)=>b.createdAt-a.createdAt);
  return {editable,preparations,gallery};
}

function queueIndex(rows:Job[]){
  const attentionByPlan=new Map<string,number>();
  let attention=0;
  const visible=rows.filter(job=>!job.hidden);
  for(const job of visible){
    if(job.status!=='failed'&&job.status!=='interrupted')continue;
    attention++;
    const planId=job.snapshot?.storyboard?.planId;
    if(planId)attentionByPlan.set(planId,(attentionByPlan.get(planId)??0)+1);
  }
  const active=visible.filter(job=>ACTIVE_STATUSES.has(job.status)).sort(compareQueueJobs).map(job=>{
    const {id,kind,status,stage,createdAt,updatedAt,startedAt,phaseStartedAt,finishedAt,progressPhase,nativeId,nativeReverseId,waitingForService}=job;
    return {id,kind,status,stage,createdAt,updatedAt,startedAt,phaseStartedAt,finishedAt,progressPhase,nativeId,nativeReverseId,
      waitingForService,planId:job.snapshot?.storyboard?.planId};
  });
  return {active,attention,attentionByPlan,total:rows.length};
}

/** Reuse compact projections after commits, while releasing large raw snapshots. */
function navigationIndex<T>(db:Store,table:'jobs'|'creations',read:()=>Promise<T>){
  let current:{version:number;value:Promise<T>;timer:ReturnType<typeof setTimeout>}|undefined;
  return ()=>{
    const version=db.tableVersion(table);
    if(current?.version===version)return current.value;
    if(current)clearTimeout(current.timer);
    const value=read();
    const release=()=>{if(current?.value===value){clearTimeout(current.timer);current=undefined;}};
    current={version,value,timer:setTimeout(release,5000)};
    void value.catch(release);
    return value;
  };
}

function cardPhotoIds(card:CharacterCard){
  return [...new Set([card.mainSourceId,...card.sourceIds,...card.versions.filter(row=>row.confirmed).map(row=>row.assetId)].filter(Boolean))];
}

function personReferenceIds(card:CharacterCard){
  try{return identitySnapshot(card).referenceIds;}catch{return [];}
}

function projectPeople(cards:CharacterCard[],assets:AssetMeta[],characterId:string){
  const ordinary=new Map(assets.filter(row=>!row.deletedAt&&!row.directorDraftImage&&!isClassifiedAsset(row)).map(row=>[row.id,row]));
  return cards.map(card=>{
    const photos=cardPhotoIds(card);
    const photoRatios=Object.fromEntries(photos.flatMap(id=>{
      const row=ordinary.get(id);
      return row&&row.width>0&&row.height>0?[[id,row.width/row.height]]:[];
    }));
    return {id:card.id,name:card.name,tags:card.tags,description:card.description,deleted:!!card.deletedAt,updatedAt:card.updatedAt,
      photos,photoRatios,restricted:photos.some(id=>!ordinary.has(id)),versionCount:card.versions.length,selected:characterId===card.id};
  });
}

function projectCatalogue(items:AssetMeta[],index:ReturnType<typeof creationIndex>){
  return items.map(item=>{
    const preparation=index.preparations.get(item.id);
    return {id:item.id,name:item.name,kind:item.kind,createdAt:item.createdAt,tags:item.tags,width:item.width,height:item.height,
      size:item.size,collection:item.collection||(preparation&&preparation!=='reverse'?referenceAssetLibraries[preparation]:undefined),
      referenceCollections:item.directorReferenceCollections,favorite:!!item.favorite,deleted:!!item.deletedAt,
      restricted:isClassifiedAsset(item),classifiedReferenceCollection:item.classifiedReferenceCollection,editable:index.editable.has(item.creationId+'|'+item.id)};
  });
}

export function createNavigationReader(db:Store,readContext:()=>Promise<NavigationContext>){
  const readCreations=navigationIndex(db,'creations',async()=>creationIndex(await db.view('creations')));
  const readQueue=navigationIndex(db,'jobs',async()=>queueIndex(await db.all('jobs')));
  return async function readNavigation(route:NavigationRoute){
    if(route==='recipes'){
      const rows=(await db.view('templates')).filter(item=>!item.deletedAt).map(item=>({
        id:item.id,name:item.name,kind:item.kind,category:item.category,description:item.description,version:item.version,
        createdAt:item.createdAt,updatedAt:item.updatedAt,default:!!item.isDefault,
      }));
      return {rows};
    }
    if(route==='professional'){
      const state=await readContext();
      return {applied:(state.draft.inputs??state.prefs.quick.inputs)?.parameters?.map(block=>block.id)??[],
        lookActive:state.lookGeneration?.active===true};
    }
    if(route==='people'){
      const [state,cards]=await Promise.all([readContext(),db.view('cards')]);
      const assets=await db.getMany('assets',cards.flatMap(cardPhotoIds));
      return {rows:projectPeople(cards,assets,state.prefs.quick.characterId)};
    }
    if(route==='status'){
      const [state,assets,cards,queue]=await Promise.all([readContext(),db.view('assets'),db.view('cards'),readQueue()]);
      return {assets:(await visibleWorkbenchAssets(db,assets.filter(item=>!item.deletedAt))).length,
        people:cards.filter(item=>!item.deletedAt).length,tasks:queue.total,activeTasks:queue.active.length,
        context:{series:(state.draft.batch??state.prefs.quick.batch)==='series',shots:state.draft.storyboard?.shots.length??0,
          hasSource:!!state.draft.sourceId,hasPrompt:!!state.draft.prompt?.trim(),promptEnabled:referenceInputs(state).recipe}};
    }
    if(route==='workbench'||route==='series'){
      const [state,creations,queue]=await Promise.all([readContext(),readCreations(),readQueue()]);
      return readWorkbenchNavigation(db,state,creations,queue,route==='series');
    }
    const [state,assets,creations]=await Promise.all([readContext(),db.view('assets'),readCreations()]);
    const allowed=await visibleWorkbenchAssets(db,assets.filter(item=>route!=='references'||item.kind!=='result'));
    const aliases=referenceCollectionIndex(state.prefs.referenceLibraries);
    return {rows:projectCatalogue(allowed.map(item=>projectAssetCollections(item,aliases)),creations),
      ...(route==='assets'?{collections:[...new Set([...Object.values(referenceAssetLibraries),
        ...Object.values(categoryReferenceLibraries),...state.prefs.referenceLibraries??[]])]}:{})};
  };
}

async function readWorkbenchNavigation(db:Store,state:NavigationContext,creations:ReturnType<typeof creationIndex>,
 queue:ReturnType<typeof queueIndex>,series:boolean){
  const {draft,prefs,referenceDraftVersion:version}=state;
  const character=prefs.quick.characterId;
  const inputs=referenceInputs(state);
  const cards=(await db.getMany('cards',[character,...inputs.additionalCardIds??[]])).filter(row=>!row.deletedAt);
  const identities=new Map(cards.map(card=>[card.id,personReferenceIds(card)]));
  const planId=series?draft.storyboard?.id:undefined;
  const galleryIds=creations.gallery.filter(row=>!planId||row.planId===planId).map(row=>row.assetId);
  const references=[
    {key:'source',label:'样片参考',enabled:inputs.source,ids:[draft.sourceId,...inputs.extraSourceIds??[]]},
    ...referenceSlots.map(key=>({key,label:{white:'白模',sketch:'线稿',decompose:'拆解图',depth:'深度图'}[key],enabled:!!inputs[key],ids:referenceIdsForSlot(inputs,key)})),
  ];
  const groups=inputs.otherReferences??[];
  const draftIds=new Set([...references.flatMap(row=>row.ids),...groups.flatMap(row=>row.assetIds)].filter(id=>id!==undefined));
  const media=await db.getMany('assets',[...draftIds,...galleryIds,...cards.flatMap(card=>[...cardPhotoIds(card),...identities.get(card.id)??[]])]);
  const visible=await visibleWorkbenchAssets(db,media.filter(row=>!row.deletedAt));
  const temporary=media.filter(row=>!row.deletedAt&&row.directorDraftImage&&draftIds.has(row.id));
  const index=new Map([...visible,...temporary].map(row=>[row.id,row]));
  const aliases=referenceCollectionIndex(prefs.referenceLibraries);
  const asset=(id:string|undefined)=>{
    const row=id?index.get(id):undefined;
    if(!row)return;
    const projected=projectAssetCollections(row,aliases);
    return {id:row.id,name:row.name,kind:row.kind,width:row.width,height:row.height,restricted:isClassifiedAsset(row),
      temporary:row.directorDraftImage===true,referenceCollections:projected.directorReferenceCollections};
  };
  const resolve=(ids:(string|undefined)[])=>[...new Set(ids)].map(asset).filter(row=>row!==undefined);
  const people=cards.map(card=>{
    const images=resolve(identities.get(card.id)??[]);
    const labels=[
      [card.mainSourceId,...card.sourceIds].some(id=>!!id&&index.has(id))?'主原照':undefined,
      card.versions.some(row=>row.confirmed&&index.has(row.assetId))?'三视图':undefined,
    ].filter(Boolean);
    return {id:card.id,name:card.name,primary:images[0]??asset(card.mainSourceId),count:images.length,labels};
  });
  const active=planId?queue.active.filter(job=>job.planId===planId):queue.active;
  const attention=planId?queue.attentionByPlan.get(planId)??0:queue.attention;
  const current=active.find(job=>job.status!=='queued'&&!job.waitingForService)??active[0];
  return {workbench:{people,identityEnabled:inputs.identity,
    references:references.map(({ids,...row})=>({...row,images:resolve(ids)})),gallery:resolve(galleryIds),
    otherReferences:groups.map(group=>({name:group.name,enabled:group.enabled,images:resolve(group.assetIds)})),
    task:{count:active.length,attention,current:current&&{id:current.id,stage:current.stage||jobStatusNames[current.status],
      updatedAt:current.updatedAt,progress:jobProgress(current)}},series:series&&!!planId},
    reference:{draft,version,character,inputs}};
}
