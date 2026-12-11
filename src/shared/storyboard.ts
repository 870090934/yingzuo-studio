import type {GenerationInputs,Ratio,Snapshot} from './types';
import {VISUAL_EFFECTS_ID} from './visual-effects';
import {referencePoseLocked,POSE_LIBRARY_ID} from './pose-expression';
import {draftSignature} from './draft-comparison';

export const storyboardRatios:Ratio[]=['auto','1:1','3:4','4:3','9:16','16:9'];
export const storyboardFacts={scene:'场景与道具',look:'人物造型连续性',light:'光线与色彩',effect:'视觉特效'} as const;
export const storyboardRefs={source:'样片',decompose:'拆解',white:'白模',sketch:'姿态线稿',modification:'修改参考'} as const;
type Fact=keyof typeof storyboardFacts;
type Ref=keyof typeof storyboardRefs;
type SharedFact={text:string;locked:boolean};
type Exception={mode:'set';text:string}|{mode:'omit'};
export interface StoryboardBrief {
 name:string;
 theme:string;
 ratio?:Ratio;
 ratioLocked:boolean;
 facts:Partial<Record<Fact,SharedFact>>;
}
export interface StoryboardShot {
 id:string;
 locked?:true;
 purpose:string;
 camera:string;
 performance:string;
 focus:string;
 continuity:string;
 ratio?:Ratio;
 exceptions:Partial<Record<Fact,Exception>>;
 omit:Ref[];
 omitAdoptedEffect?:boolean;
}
export interface StoryboardPlan {
 schema:1;
 id:string;
 revision:number;
 preset?:string;
 brief:StoryboardBrief;
 shots:StoryboardShot[];
}
export interface FrozenStoryboardShot {
 schema:1;
 planId:string;
 revision:number;
 preset?:string;
 brief:StoryboardBrief;
 shot:StoryboardShot;
 position:number;
 total:number;
}
export interface StoryboardPreview {
 shotId:string;
 position:number;
 ratio:Ratio;
 referenceIds:string[];
 full:string;
 compact:string;
 owners:string[];
 identity?:string;
}
export const storyboardTextLimits={name:80,theme:800,fact:1200,purpose:160,camera:600,performance:800,focus:600,continuity:600};
const invalid=()=>Error('分镜计划格式无效或文字过长');
const safeId=(value:unknown):value is string=>typeof value==='string'&&/^[\w-]{1,100}$/.test(value);
const object=(value:unknown):Record<string,unknown>=>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw invalid();
 return value as Record<string,unknown>;
};
function text(value:unknown,max:number):string {
 if(typeof value!=='string'||value.length>max)throw invalid();
 return value;
}
function ratio(value:unknown):Ratio|undefined {
 if(value===undefined)return;
 if(!storyboardRatios.includes(value as Ratio))throw invalid();
 return value as Ratio;
}
function keys<T extends object>(value:T){return Object.keys(value) as (keyof T)[];}
const factKeys=keys(storyboardFacts);
const referenceKeys=keys(storyboardRefs);
function readBrief(value:unknown):StoryboardBrief {
 const b=object(value),raw=object(b.facts);
 if(typeof b.ratioLocked!=='boolean')throw invalid();
 const facts:StoryboardBrief['facts']={};
 for(const key of factKeys){
  if(raw[key]===undefined)continue;
  const f=object(raw[key]);
  if(typeof f.locked!=='boolean')throw invalid();
  facts[key]={text:text(f.text,storyboardTextLimits.fact),locked:f.locked};
 }
 const format=ratio(b.ratio);
 return {name:text(b.name,storyboardTextLimits.name),theme:text(b.theme,storyboardTextLimits.theme),...(format?{ratio:format}:{}),ratioLocked:b.ratioLocked,facts};
}
function readShot(value:unknown):StoryboardShot {
 const s=object(value),raw=object(s.exceptions);
 if(s.locked!==undefined&&typeof s.locked!=='boolean')throw invalid();
 if(s.omitAdoptedEffect!==undefined&&typeof s.omitAdoptedEffect!=='boolean')throw invalid();
 if(!safeId(s.id)||!Array.isArray(s.omit)||s.omit.some(k=>!referenceKeys.includes(k)))throw invalid();
 const exceptions:StoryboardShot['exceptions']={};
 for(const key of factKeys){
  if(raw[key]===undefined)continue;
  const item=object(raw[key]);
  if(item.mode==='set')exceptions[key]={mode:'set',text:text(item.text,storyboardTextLimits.fact)};
  else if(item.mode==='omit')exceptions[key]={mode:'omit'};
  else throw invalid();
 }
 const format=ratio(s.ratio);
 return {id:s.id,...(s.locked===true?{locked:true as const}:{}),purpose:text(s.purpose,storyboardTextLimits.purpose),camera:text(s.camera,storyboardTextLimits.camera),performance:text(s.performance,storyboardTextLimits.performance),focus:text(s.focus,storyboardTextLimits.focus),continuity:text(s.continuity,storyboardTextLimits.continuity),...(format?{ratio:format}:{}),exceptions,...(s.omitAdoptedEffect?{omitAdoptedEffect:true}:{}),omit:referenceKeys.filter(key=>(s.omit as Ref[]).includes(key))};
}
export function readStoryboardPlan(value:unknown):StoryboardPlan {
 const p=object(value);
 const revision=p.revision as number;
 if(p.schema!==1||!safeId(p.id)||!Number.isSafeInteger(revision)||revision<1||p.preset!==undefined&&!safeId(p.preset)||!Array.isArray(p.shots)||!p.shots.length)throw invalid();
 if(JSON.stringify(value).length>200000)throw Error('分镜计划已超过本地草稿容量，请精简正文');
 const shots=p.shots.map(readShot);
 if(new Set(shots.map(s=>s.id)).size!==shots.length)throw Error('分镜编号重复');
 return {schema:1,id:p.id,revision,...(p.preset?{preset:p.preset as string}:{}),brief:readBrief(p.brief),shots};
}

/** Apply to the persisted old plan inside the original draft CAS as well as local editor updates. */
export function assertStoryboardEdit(previous:StoryboardPlan|undefined,next:StoryboardPlan|undefined):void {
 if(!previous||!next||previous.id!==next.id)return;
 const before=readStoryboardPlan(previous),after=readStoryboardPlan(next);
 if(before.brief.ratioLocked&&before.brief.ratio!==after.brief.ratio)throw Error('全组画幅已锁定，请先明确解锁');
 for(const key of factKeys){
  const old=before.brief.facts[key];
  if(old?.locked&&old.text!==after.brief.facts[key]?.text)throw Error(storyboardFacts[key]+'已锁定，请先明确解锁');
 }
 const indexes=new Map(after.shots.map((shot,index)=>[shot.id,index] as const));
 for(const [index,shot] of before.shots.entries()){
  if(!shot.locked)continue;
  const nextIndex=indexes.get(shot.id);
  if(nextIndex===undefined)throw Error('不能删除锁定的镜头');
  const withoutLock=(item:StoryboardShot)=>{const {locked,...editable}=item;return editable;};
  if(draftSignature(withoutLock(shot))!==draftSignature(withoutLock(after.shots[nextIndex])))
   throw Error('镜头已锁定，请先明确解锁');
  if(before.shots.some((candidate,originalIndex)=>{
   const currentIndex=indexes.get(candidate.id);
   return currentIndex!==undefined&&originalIndex!==index&&(originalIndex<index)!==(currentIndex<nextIndex);
  }))throw Error('不能改变锁定镜头的相对顺序');
 }
}
export function readFrozenStoryboard(value:unknown):FrozenStoryboardShot {
 const f=object(value),position=f.position as number,total=f.total as number;
 if(!Number.isSafeInteger(position)||!Number.isSafeInteger(total)||position<1||position>total)throw invalid();
 const plan=readStoryboardPlan({schema:f.schema,id:f.planId,revision:f.revision,preset:f.preset,brief:f.brief,shots:[f.shot]});
 const frozen={schema:1 as const,planId:plan.id,revision:plan.revision,preset:plan.preset,brief:plan.brief,shot:plan.shots[0],position,total};
 const issue=storyboardShotIssue(frozen);
 if(issue)throw Error(issue);
 return frozen;
}
export function storyboardShotIssue(frozen:FrozenStoryboardShot):string|undefined {
 const {brief,shot,position}=frozen,where='第 '+position+' 镜';
 if(!brief.name.trim()||!brief.theme.trim())return '请填写系列名称与创作命题';
 if(!shot.purpose.trim()||![shot.camera,shot.performance,shot.focus].some(t=>t.trim()))return where+'需要用途，以及至少一项取景、表演或画面焦点';
 if(brief.ratioLocked&&shot.ratio)return where+'使用了逐镜画幅，但全组画幅已锁定';
 if(shot.omitAdoptedEffect&&brief.facts.effect?.locked)return where+'不能取消全组已锁定的视觉特效';
 for(const key of factKeys){
  const change=shot.exceptions[key];
  if(!change)continue;
  if(brief.facts[key]?.locked)return where+'试图覆盖已锁定的'+storyboardFacts[key];
  if(change.mode==='set'&&!change.text.trim())return where+'的'+storyboardFacts[key]+'覆盖内容为空';
 }
}
export function freezeStoryboard(plan:StoryboardPlan,selected?:string[]):FrozenStoryboardShot[]{
 return plan.shots.flatMap((shot,index)=>!selected||selected.includes(shot.id)?
  [readFrozenStoryboard({schema:1,planId:plan.id,revision:plan.revision,preset:plan.preset,brief:plan.brief,shot,position:index+1,total:plan.shots.length})]:[]);
}
export function emptyStoryboardShot():StoryboardShot{
 return {id:crypto.randomUUID(),purpose:'',camera:'',performance:'',focus:'',continuity:'',exceptions:{},omit:[]};
}
export function storyboardInputs(inputs:GenerationInputs,shot:StoryboardShot):GenerationInputs{
 return {...inputs,
  ...(shot.omitAdoptedEffect&&inputs.parameters?{parameters:inputs.parameters.filter(block=>block.id!==VISUAL_EFFECTS_ID)}:{}),
  ...(shot.omit.includes('source')?{source:false,extraSourceIds:undefined,usePalette:false}:{}),
  ...(shot.omit.includes('decompose')?{decompose:false,decomposeId:undefined,extraDecomposeIds:undefined}:{}),
  ...(shot.omit.includes('white')?{white:false,whiteId:undefined,extraWhiteIds:undefined}:{}),
  ...(shot.omit.includes('sketch')?{sketch:false,sketchId:undefined}:{})};
}
export function storyboardFormat(frozen:FrozenStoryboardShot,base:Ratio,camera?:Ratio):Ratio{
 return camera??frozen.shot.ratio??frozen.brief.ratio??base;
}
export function storyboardDirection(snapshot:Snapshot,compact=false):string{
 const f=snapshot.storyboard;
 if(!f)return '';
 const {brief,shot}=f;
 const blocks=snapshot.inputs?.parameters??[];
 const locks=snapshot.preserveFrom?.reference??[];
 const cameraOwner=blocks.some(b=>b.id==='camera_variation')||locks.some(t=>/^(构图|取景|机位|景别|composition)$/i.test(t));
 const poseOwner=blocks.some(b=>b.id===POSE_LIBRARY_ID)||referencePoseLocked(snapshot.preserveFrom)||!!(snapshot.inputs?.white||snapshot.inputs?.sketch);
 const anchors=factKeys.flatMap(key=>{
  const fact=brief.facts[key],local=shot.exceptions[key];
  const value=local?.mode==='omit'?'':local?.mode==='set'?local.text:fact?.text;
  return value?.trim()?[(local?'本镜建议 · ':fact?.locked?'共享锁定 · ':'共享 · ')+storyboardFacts[key]+'：'+value.trim()]:[];
 });
 const notes=[
  '静态组照「'+brief.name.trim()+'」 · 第 '+f.position+'/'+f.total+' 镜 · '+shot.purpose.trim(),
  '创作命题：'+brief.theme.trim(),
  ...anchors,
  shot.camera.trim()&&(cameraOwner?'取景建议（仅采用已设镜头与锁允许的细节）：':'本镜取景：')+shot.camera.trim(),
  shot.performance.trim()&&(poseOwner?'表演建议（已采用或保留的姿态及明确姿态参考优先）：':'本镜表演：')+shot.performance.trim(),
  shot.focus.trim()&&'画面焦点：'+shot.focus.trim(),
  shot.continuity.trim()&&'本镜连续性：'+shot.continuity.trim(),
 ];
 if(!compact)notes.push('每镜独立生成一张静态照片。保持同一人物与已采用的妆服、身体比例和场景事实。只在本镜明确设计的取景、表演和允许变化范围内改动。已采用专业参数、明确保留项和本次修改优先；在它们未指定的取景和表演上，本镜计划优先于共用配方或样片构图。输出一张完整照片，不输出分镜板、拼贴、排版或九宫格。');
 return notes.filter(Boolean).join('\n');
}
