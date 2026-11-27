import {draftSignature} from './draft-comparison';
import type {AssetMeta,Creation,Job} from './types';
import type {FrozenStoryboardShot} from './storyboard';

export function seriesCandidates(frozen:FrozenStoryboardShot,creations:readonly Creation[],jobs:readonly Job[],assets:readonly AssetMeta[]){
 const done=new Map(jobs.filter(job=>job.kind==='generate'&&job.status==='done').map(job=>[job.id,job]));
 const visible=new Map(assets.filter(asset=>asset.kind==='result'&&asset.deletedAt===undefined).map(asset=>[asset.id,asset]));
 const sameShot=(shot:FrozenStoryboardShot|undefined)=>shot?.planId===frozen.planId&&shot.shot?.id===frozen.shot.id;
 return creations.flatMap(creation=>{
  const shot=creation.snapshot?.storyboard;
  const job=done.get(creation.jobId),asset=visible.get(creation.assetId);
  if(!shot||!sameShot(shot)||!job||!asset||asset.creationId!==creation.id||
     job.resultIds.length!==1||job.resultIds[0]!==asset.id||draftSignature(job.snapshot.storyboard)!==draftSignature(shot))return [];
  return [{creation,job,asset,revision:shot.revision}];
 }).sort((a,b)=>b.revision-a.revision||b.creation.createdAt-a.creation.createdAt||a.creation.id.localeCompare(b.creation.id));
}
