import {draftSignature} from './draft-comparison';
import {readStoryboardPlan,storyboardFacts,type StoryboardBrief,type StoryboardPlan} from './storyboard';

const labels={theme:'创作命题',ratio:'全组画幅',...storyboardFacts};
type Key=keyof typeof labels;
const keys=Object.keys(labels) as Key[];
export type SharedStoryboard={kind:'storyboard-shared';schema:1;brief:StoryboardBrief};

export function sharedStoryboard(plan:StoryboardPlan):SharedStoryboard {
 // The portable file holds creative conditions. It has no shots, people, asset IDs or permissions.
 return {kind:'storyboard-shared',schema:1,brief:{...structuredClone(plan.brief),name:''}};
}
export function readSharedStoryboard(value:unknown,plan:StoryboardPlan):SharedStoryboard {
 const file=value as Partial<SharedStoryboard>|null;
 if(file?.kind!=='storyboard-shared'||file.schema!==1)throw Error('文件不是共享分镜设定');
 const brief=readStoryboardPlan({...plan,brief:file.brief}).brief;
 return {kind:file.kind,schema:file.schema,brief};
}

function field(brief:StoryboardBrief,key:Key){
 if(key==='theme')return brief.theme;
 if(key==='ratio')return brief.ratio;
 return brief.facts[key]?.text;
}
export function sharedStoryboardChanges(plan:StoryboardPlan,source:SharedStoryboard){
 return keys.flatMap(key=>{
  const before=field(plan.brief,key),after=field(source.brief,key);
  if(after===undefined||before===after)return [];
  const locked=key==='theme'?false:key==='ratio'?plan.brief.ratioLocked:!!plan.brief.facts[key]?.locked;
  return [{key,label:labels[key],before,after,locked}];
 });
}

export function applySharedStoryboard(plan:StoryboardPlan,source:SharedStoryboard,picked:readonly Key[],expected:string){
 if(draftSignature(plan)!==expected)throw Error('当前分镜已经变化，请重新预览共享设定');
 const changes=sharedStoryboardChanges(plan,source).filter(change=>picked.includes(change.key));
 if(!changes.length||changes.length!==picked.length||changes.some(change=>change.locked))throw Error('所选共享设定缺失或已锁定');
 const brief=structuredClone(plan.brief);
 for(const {key,after} of changes){
  if(key==='theme')brief.theme=source.brief.theme;
  else if(key==='ratio')brief.ratio=source.brief.ratio;
  else brief.facts[key]={text:after,locked:false};
 }
 return readStoryboardPlan({...plan,revision:plan.revision+1,brief});
}
