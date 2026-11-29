import {Fragment,useState} from 'react';
import {ART_STYLE_ID,artOptions,artVariables,type ArtVariable} from '../shared/art-style/catalog';
import {draftSignature} from '../shared/draft-comparison';
import type {ParameterBlock} from '../shared/parameter-blocks';
import {workspaceParameterLibraries} from '../shared/parameter-catalog';
import {scenePoseIssue,sceneTargetNames,SCENE_ID} from '../shared/scene-styling';
import type {AssetMeta,Creation,WorkbenchDraft} from '../shared/types';
import {effectSceneIssue} from '../shared/visual-effects';
import {FrozenTextRestore} from './FrozenTextRestore';

function recordedFields(block:ParameterBlock|undefined){
 const fields=new Map<string,string>();
 if(!block)return fields;
 if(block.ratio)fields.set('画幅',block.ratio);
 if(block.libraryVersion)fields.set('专业库版本',block.libraryVersion);
 if(block.presetId)fields.set('预设',block.presetId);
 if(block.optionIds?.length)fields.set('已记录选项',block.optionIds.join('、'));
 for(const [key,value] of Object.entries(block.artStyle?.choice?.locks??{}))fields.set('艺术表现锁定 · '+key,value);
 if(block.scene)fields.set('场景锁定',block.scene.locks.join('、')||'没有记录的锁定项');
 if(block.wardrobe)fields.set('服装锁定',block.wardrobe.locks.join('、')||'没有记录的锁定项');
 if(block.effectSceneBinding)fields.set('特效场景物件',block.effectSceneBinding.label);
 if(block.poseSceneTargets)for(const [key,target] of Object.entries(block.poseSceneTargets)){
  if(target)fields.set('姿态场景物件 · '+sceneTargetNames[key as keyof typeof sceneTargetNames],target.name);
 }
 const choice=block.lookChoice??block.scene?.choice??block.wardrobe?.choice;
 if(choice){
  for(const [key,value] of Object.entries(choice.selections))fields.set(key,value.join('、')||'已清空');
  for(const [key,value] of Object.entries(choice.custom_values))fields.set(key+' · 自定义',value||'已清空');
  for(const layer of choice.layers??[]){
   if(!layer.instanceId)continue;
   const label='灯层 '+layer.instanceId;
   fields.set(label,layer.enabled?'启用':'停用');
   for(const [key,value] of Object.entries(layer.selections))fields.set(label+' · '+key,value.join('、')||'已清空');
   for(const [key,value] of Object.entries(layer.custom_values))fields.set(label+' · '+key+' · 自定义',value||'已清空');
  }
 }
 return fields;
}

export function FrozenPlanReview({creation,draft,assets,onReviewOwner}:{
 creation:Creation;
 draft:WorkbenchDraft;
 assets:readonly AssetMeta[];
 onReviewOwner?:(owner:string)=>void;
}){
 const [show,setShow]=useState('all');
 const snapshot=creation.snapshot;
 const frozen=snapshot?.inputs?.parameters??[];
 const current=draft.inputs?.parameters??[];
 const scene=current.find(block=>block.id===SCENE_ID)?.scene;
 const owners=[...new Set([...frozen,...current].map(block=>block.id))];
 const references=creation.actualReferenceIds;
 const shot=snapshot?.storyboard;
 const prompt=creation.effectivePrompt??creation.prompt;
 return <details className="detail-section frozen-plan-review">
  <summary>查看作品冻结方案与差异</summary>
  <dl className="metadata">
   <dt>冻结画幅</dt><dd>{snapshot?.ratio??'未知'}</dd>
   {shot?.shot?.id&&<><dt>原分镜</dt><dd>第 {shot.position} 镜 · 修订 {shot.revision} · {shot.shot.purpose}</dd></>}
   <dt>冻结选图</dt><dd>{references?references.length+' 张':'未知'}</dd>
  </dl>
  {references&&references.length>0&&<ol aria-label="冻结选图及通道证据">{references.map((id,index)=>{
   const visible=assets.find(asset=>asset.id===id&&asset.deletedAt===undefined);
   return <li key={index}>{visible?.name??'当前不可查看'} · 上传状态未知 · 通道用途未知</li>;
  })}</ol>}
  <details><summary>{creation.effectivePrompt!==undefined?'本机记录的有效正文':'原归档正文'}</summary>
   <pre className="prompt-record">{prompt??'未知'}</pre>
  </details>
  {location.protocol==='chrome-extension:'&&new URLSearchParams(location.search).get('standalone')==='1'&&
    <FrozenTextRestore creationId={creation.id} shot={shot?{planId:shot.planId,shotId:shot.shot.id}:undefined}/>}
  <h4>与已保存工作台比较</h4>
  <label>专业配置范围 <select value={show} onChange={event=>setShow(event.target.value)}>
   <option value="all">全部记录</option><option value="configured">工作台已配置</option><option value="changes">有差异或待核对</option>
  </select></label>
  {!owners.length&&<p className="muted">没有可比较的专业配置。</p>}
  {owners.map(id=>{
   const before=frozen.find(block=>block.id===id);
   const now=current.find(block=>block.id===id);
   const same=!!before&&!!now&&draftSignature(before)===draftSignature(now);
   const issue=effectSceneIssue(now,scene)??scenePoseIssue(now?.poseSceneTargets,scene?.choice,now?.optionIds??[]);
   if((show==='changes'&&same&&!issue)||(show==='configured'&&!now))return null;
   const oldFields=recordedFields(before),newFields=recordedFields(now);
   const fields=[...new Set([...oldFields.keys(),...newFields.keys()])];
   const mayOpen=id===ART_STYLE_ID||Object.hasOwn(workspaceParameterLibraries,id);
   return <details key={id} className="frozen-plan-owner">
    <summary>{before?.name??now?.name??id} · {same?'一致':before&&now?'有差异':'一侧缺少记录'}</summary>
    {fields.length>0&&<dl className="metadata">{fields.filter(key=>show!=='changes'||oldFields.get(key)!==newFields.get(key)).map(key=>{
     const lock=key.startsWith('艺术表现锁定 · ')?key.match(/"(V\d{2})"\]$/)?.[1] as ArtVariable|undefined:undefined;
     const display=(value:string|undefined)=>value===undefined?'未知':lock?artOptions[lock]?.[value]??value:value;
     return <Fragment key={key}><dt title={lock?key:undefined}>{lock?'锁定 · '+artVariables[lock]:key}</dt>
      <dd>作品：{display(oldFields.get(key))} · 工作台：{display(newFields.get(key))}</dd></Fragment>;
    })}</dl>}
    <h5>作品记录</h5><pre className="prompt-record">{before?.text??'未知'}</pre>
    <h5>工作台记录</h5><pre className="prompt-record">{now?.text??'未知'}</pre>
    {issue&&<p className="muted">{issue}</p>}
    {(now?.effectSceneBinding||now?.poseSceneTargets)&&onReviewOwner&&
     <button type="button" className="button small" onClick={()=>onReviewOwner(SCENE_ID)}>查看关联场景配置</button>}
    {mayOpen&&onReviewOwner&&<button type="button" className="button small" onClick={()=>onReviewOwner(id)}>打开所属配置器核对锁与选项</button>}
   </details>;
  })}
  {owners.length>0&&<p className="muted">此处只读。采用或调整设置时，请在所属配置器重新核对锁定项。</p>}
 </details>;
}
