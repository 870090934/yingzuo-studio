import type {AppState,AssetMeta,PreparationKind} from '../shared/types';

export type ImagePreparationKind=Exclude<PreparationKind,'reverse'>;
type PreparationReference={asset:AssetMeta;kind:ImagePreparationKind;sourceId?:string};
const isImagePreparation=(kind:string|undefined):kind is ImagePreparationKind=>kind==='decompose'||kind==='white'||kind==='sketch';

/** Saved outputs offered for explicit selection; never used to fill automatic job bindings. */
export function preparationReferences(state:Pick<AppState,'assets'|'creations'|'jobs'>):PreparationReference[]{
 const creations=new Map(state.creations.map(creation=>[creation.id,creation]));
 const completed=new Map<string,{kind:ImagePreparationKind;sourceId?:string}>();
 for(const job of state.jobs)if(job.status==='done'&&isImagePreparation(job.kind))for(const id of job.resultIds)completed.set(id,{kind:job.kind,sourceId:job.snapshot.sourceId});
 return state.assets.flatMap(asset=>{
  if(asset.deletedAt)return [];
  const creation=creations.get(asset.creationId??'');const kind=creation?.snapshot?.preparation?.kind;
  const info=creation?.assetId===asset.id&&isImagePreparation(kind)?{kind,sourceId:creation.snapshot.sourceId}:completed.get(asset.id);
  return info?[{asset,...info}]:[];
 }).sort((a,b)=>b.asset.createdAt-a.asset.createdAt);
}
