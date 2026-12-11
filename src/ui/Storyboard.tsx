import {useRef,useState} from 'react';
import type {AppState,Job,Ratio,Snapshot} from '../shared/types';
import {assertStoryboardEdit,emptyStoryboardShot,readStoryboardPlan,storyboardDirection,storyboardFacts,storyboardRatios,storyboardRefs,storyboardTextLimits,type StoryboardPlan,type StoryboardPreview,type StoryboardShot} from '../shared/storyboard';
import {newStoryboard,storyboardPresets} from '../shared/storyboard-presets';
import {Field,AssetImage} from './common';
import {jobStatusNames} from './jobDetails';
import {StoryboardSharedTools} from './StoryboardSharedTools';
import {SeriesExportControl} from './SeriesExportControl';
import {SeriesDependenciesPanel} from './SeriesDependenciesPanel';
import {readSeriesWorkbenchSelection,type SeriesWorkbenchSelection} from '../shared/shooting-sheet';
import type {DraftScope} from '../shared/draft-target';

type Props={
 value?:StoryboardPlan;
 onChange:(plan:StoryboardPlan)=>void;
 onPreview:(shotId:string)=>Promise<StoryboardPreview>;
 onShoot?:(shotId:string)=>void;
 onShootSelected?:(shotIds:string[])=>void;
 onJob?:(id:string)=>void;
 assets:AppState['assets'];
 jobs:Job[];
 activeRefs:(keyof typeof storyboardRefs)[];
 hasAdoptedEffect?:boolean;
 identityName?:string;
 disabled?:boolean;
 contextKey:string;
 authoritativePlan?:boolean;
 selection?:SeriesWorkbenchSelection;
 onSelectionChange?:(next:SeriesWorkbenchSelection)=>void;
 onOpenDraft?:(scope:DraftScope)=>void;
};
const factKeys=Object.keys(storyboardFacts) as (keyof typeof storyboardFacts)[];
const refs=Object.keys(storyboardRefs) as (keyof typeof storyboardRefs)[];
const shotFields=[
 ['purpose','镜头用途'],
 ['camera','景别、机位与构图'],
 ['performance','位置、姿态、视线与情绪'],
 ['focus','画面焦点'],
 ['continuity','本镜连续性'],
] as const;

function Format({value,onChange,disabled,inherit}:{value?:Ratio;onChange:(ratio?:Ratio)=>void;disabled?:boolean;inherit:string}){
 return <select value={value??''} disabled={disabled} onChange={event=>onChange((event.target.value||undefined) as Ratio|undefined)}>
  <option value="">{inherit}</option>
  {storyboardRatios.map(r=><option key={r} value={r}>{r==='auto'?'自动':r}</option>)}
 </select>;
}

export function StoryboardEditor({value:plan,onChange,onPreview,onShoot,onShootSelected,onJob,assets,jobs,activeRefs,hasAdoptedEffect,identityName,disabled,contextKey,authoritativePlan,selection,onSelectionChange,onOpenDraft}:Props){
 const [localSelection,setLocalSelection]=useState<SeriesWorkbenchSelection>();
 const currentSelection=plan&&readSeriesWorkbenchSelection(plan,onSelectionChange?selection:localSelection);
 const runIds=[...currentSelection?.shotIds??[]];
 function updateSelection(next:SeriesWorkbenchSelection){(onSelectionChange??setLocalSelection)(next);}
 function setSelected(focusedShotId:string){
  if(currentSelection)updateSelection({...currentSelection,focusedShotId:focusedShotId||undefined});
 }
 function toggleRunShot(planId:string,id:string,checked:boolean){
  if(!currentSelection||currentSelection.planId!==planId)return;
  updateSelection({...currentSelection,shotIds:checked?[...new Set([...runIds,id])]:runIds.filter(item=>item!==id)});
 }
 const [view,setView]=useState<{key:string;data?:StoryboardPreview;error?:string}>();
 const [previewing,setPreviewing]=useState(false);
 const [full,setFull]=useState(false);
 const [fileError,setFileError]=useState('');
 const [undo,setUndo]=useState<StoryboardPlan>();
 const file=useRef<HTMLInputElement>(null);
 const shot=plan?.shots.find(s=>s.id===currentSelection?.focusedShotId)??plan?.shots[0];
 const number=plan&&shot?plan.shots.indexOf(shot)+1:0;
 const key=JSON.stringify([plan?.id,plan?.revision,shot?.id,contextKey]);
 const current=view?.key===key?view:undefined;
 function update(patch:Partial<StoryboardPlan>){
  if(!plan)return;
  const next={...plan,...patch,revision:plan.revision+1};
  try{assertStoryboardEdit(plan,next);setFileError('');setUndo(plan);onChange(next);}catch(error){setFileError((error as Error).message);}
 }
 function shotPatch(patch:Partial<StoryboardShot>){
  if(!plan||!shot)return;
  update({shots:plan.shots.map(s=>s.id===shot.id?{...s,...patch}:s)});
 }
 function move(offset:number){
  if(!plan||!shot)return;
  const index=number-1,dest=index+offset;
  if(dest<0||dest>=plan.shots.length)return;
  const shots=[...plan.shots];shots.splice(index,1);shots.splice(dest,0,shot);
  update({shots});
  setSelected(shot.id);
 }
 function append(){
  if(!plan)return;
  const added=emptyStoryboardShot();
  update({shots:[...plan.shots,added]});
  setSelected(added.id);
 }
 function remove(){
  if(!plan||!shot||plan.shots.length===1)return;
  const shots=plan.shots.filter(s=>s.id!==shot.id);
  update({shots});
  updateSelection({planId:plan.id,shotIds:runIds.filter(id=>id!==shot.id),focusedShotId:shots[Math.min(number-1,shots.length-1)].id});
 }
 async function preview(){
  if(!shot)return;
  setPreviewing(true);
  try{setView({key,data:await onPreview(shot.id)});}
  catch(error){setView({key,error:(error as Error).message});}
  finally{setPreviewing(false);}
 }
 function saveFile(){
  if(!plan)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(plan,null,2)],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;
  link.download=(plan.brief.name.replace(/[<>:"/\\|?*]/g,'-').trim()||'映作分镜')+'.json';
  link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 async function importFile(input:File){
  try{
   if(input.size>800000)throw Error('分镜文件过大');
   const ready=readStoryboardPlan(JSON.parse(await input.text()));
   const next={...ready,id:crypto.randomUUID(),revision:1};
   onChange(next);
   updateSelection({planId:next.id,shotIds:[],focusedShotId:next.shots[0].id});setFileError('');
  }catch(error){setFileError('打开方案失败。'+(error as Error).message);}
 }
 const latest=new Map<string,Job>();
 if(plan)for(const job of jobs){
  const item=job.snapshot.storyboard;if(item?.planId!==plan.id)continue;
  const previous=latest.get(item.shot.id);
  if(!previous||previous.createdAt<=job.createdAt)latest.set(item.shot.id,job);
 }
 const prior=shot&&latest.get(shot.id);
 return <section className="storyboard" aria-label="静态摄影分镜">
  <div className="storyboard-heading">
   <div><h3>{plan?.brief.name||'选择分镜起点'}</h3><p className="muted">{plan?plan.shots.length+' 镜 · 编辑版本 '+plan.revision:'选择预设，或写下自己的主题并逐镜设计。'}</p></div>
   <div className="actions">
    {plan&&undo?.id===plan.id&&undo.revision+1===plan.revision&&
     <button type="button" className="button small" disabled={disabled} onClick={()=>{
      const restored={...undo,revision:plan.revision+1};
      try{assertStoryboardEdit(plan,restored);onChange(restored);setUndo(undefined);}catch(error){setFileError((error as Error).message);}
     }}>撤销上一步</button>}
   {plan&&<button type="button" className="button small" onClick={saveFile}>导出分镜方案</button>}
   {plan&&location.protocol==='chrome-extension:'&&new URLSearchParams(location.search).get('standalone')==='1'&&
    <SeriesExportControl plan={plan} shotIds={runIds} disabled={disabled}/>}
    <button type="button" className="button small" disabled={disabled} onClick={()=>file.current?.click()}>打开分镜方案</button>
    <input ref={file} type="file" accept=".json,application/json" hidden onChange={e=>{const input=e.target.files?.[0];e.target.value='';if(input)void importFile(input);}}/>
   </div>
  </div>
  <details className="storyboard-presets" open={!plan}>
   <summary>{plan?'更换分镜预设':'分镜预设'}</summary>
   <div className="storyboard-preset-list">
    {storyboardPresets.map(p=><button type="button" disabled={disabled} className="button storyboard-preset" key={p.id} onClick={()=>{onChange(newStoryboard(p));setSelected('');}}>
     <small>{p.family} · {p.shots.length} 镜</small><strong>{p.brief.name}</strong><span>{p.brief.theme}</span>
    </button>)}
    <button type="button" className="button storyboard-preset" disabled={disabled} onClick={()=>{onChange(newStoryboard());setSelected('');}}>
     <strong>自定义计划</strong><span>从一个空白镜头开始。按需要增删。</span>
    </button>
   </div>
  </details>
  {plan&&shot&&<>
   {authoritativePlan&&<SeriesDependenciesPanel key={plan.id+':'+plan.revision} plan={plan} disabled={disabled}/>}
   <details className="storyboard-brief" open>
    <summary>全组设定</summary>
    {onOpenDraft&&<button type="button" className="button small" disabled={disabled} onClick={()=>onOpenDraft({
     kind:'seriesGlobal',planId:plan.id,planRevision:plan.revision,
    })}>编辑系列全局正文</button>}
    <p className="storyboard-identity muted">人物卡　{identityName||'未采用'}</p>
   <StoryboardSharedTools plan={plan} disabled={disabled} onAdopt={next=>update({brief:next.brief})}/>
    <fieldset disabled={disabled}>
     <div className="storyboard-fields">
      <Field label="系列名称"><input value={plan.brief.name} maxLength={storyboardTextLimits.name} onChange={e=>update({brief:{...plan.brief,name:e.target.value}})}/></Field>
      <Field label="全组画幅"><Format value={plan.brief.ratio} disabled={plan.brief.ratioLocked} inherit="沿用工作台或作品画幅" onChange={ratio=>update({brief:{...plan.brief,ratio}})}/></Field>
     </div>
     <label className="check"><input type="checkbox" checked={plan.brief.ratioLocked} onChange={e=>update({brief:{...plan.brief,ratioLocked:e.target.checked}})}/>锁定全组画幅</label>
     <Field label="创作命题"><textarea aria-label="全组创作命题" value={plan.brief.theme} rows={2} maxLength={storyboardTextLimits.theme} onChange={e=>update({brief:{...plan.brief,theme:e.target.value}})}/></Field>
     <div className="storyboard-fields">
      {factKeys.map(f=>{
       const fact=plan.brief.facts[f]??{text:'',locked:false};
       const write=(patch:Partial<typeof fact>)=>update({brief:{...plan.brief,facts:{...plan.brief.facts,[f]:{...fact,...patch}}}});
       return <div key={f}>
        <Field label={storyboardFacts[f]}><textarea rows={2} disabled={fact.locked} maxLength={storyboardTextLimits.fact} value={fact.text} onChange={e=>write({text:e.target.value})}/></Field>
        <label className="check"><input type="checkbox" checked={fact.locked} onChange={e=>write({locked:e.target.checked})}/>锁定{storyboardFacts[f]}</label>
       </div>;
      })}
     </div>
    </fieldset>
   </details>
   <div className="storyboard-workspace">
    <nav className="storyboard-shots" aria-label="逐镜顺序">
     <ol>{plan.shots.map((s,index)=>{
      const record=latest.get(s.id);
      return <li key={s.id}>
       {onShootSelected&&<input type="checkbox" aria-label={'选择第 '+(index+1)+' 镜参与生成'} checked={runIds.includes(s.id)}
        disabled={disabled} onChange={event=>toggleRunShot(plan.id,s.id,event.target.checked)}/>}
       <button className="button" type="button" aria-pressed={s.id===shot.id} onClick={()=>setSelected(s.id)}>
       <span>{String(index+1).padStart(2,'0')}</span><strong>{s.purpose||'待填写用途'}</strong>{record&&<small>{jobStatusNames[record.status]}</small>}
      </button></li>;
     })}</ol>
     <div className="actions">
      <button type="button" className="button small" disabled={disabled} onClick={append}>添加镜头</button>
      {onShootSelected&&<button type="button" className="button small" disabled={disabled||!runIds.length}
       onClick={()=>onShootSelected(runIds)}>{runIds.length?'生成选中的 '+runIds.length+' 镜':'生成选中镜头'}</button>}
     </div>
    </nav>
    <div className="storyboard-shot">
     <div className="storyboard-heading"><h4>第 {number} 镜</h4><div className="actions">
      <button type="button" className="button small" disabled={disabled||shot.locked||number===1||plan.shots[number-2]?.locked} onClick={()=>move(-1)}>上移</button>
      <button type="button" className="button small" disabled={disabled||shot.locked||number===plan.shots.length||plan.shots[number]?.locked} onClick={()=>move(1)}>下移</button>
      <button type="button" className="button small" disabled={disabled||shot.locked||plan.shots.length===1} onClick={remove}>删除此镜</button>
     </div></div>
     <label className="check"><input type="checkbox" checked={!!shot.locked} disabled={disabled}
      onChange={event=>shotPatch({locked:event.target.checked?true:undefined})}/>锁定此镜内容与顺序</label>
     {onOpenDraft&&<button type="button" className="button small" disabled={disabled} onClick={()=>onOpenDraft({
      kind:'seriesShot',planId:plan.id,planRevision:plan.revision,shotId:shot.id,
     })}>编辑本镜正文</button>}
     <fieldset disabled={disabled||shot.locked}>
      {shotFields.map(([field,label])=><Field key={field} label={label}>{field==='purpose'?
       <input value={shot[field]} maxLength={storyboardTextLimits[field]} onChange={e=>shotPatch({[field]:e.target.value})}/>:
       <textarea rows={2} value={shot[field]} maxLength={storyboardTextLimits[field]} onChange={e=>shotPatch({[field]:e.target.value})}/>}</Field>)}
      <Field label="本镜画幅" hint={plan.brief.ratioLocked?'全组画幅已锁定。':'已采用的专业镜头画幅仍须与计划一致。'}>
       <Format value={shot.ratio} disabled={plan.brief.ratioLocked&&!shot.ratio} inherit="继承全组画幅" onChange={ratio=>shotPatch({ratio})}/>
      </Field>
      <details open={Object.keys(shot.exceptions).length>0}>
       <summary>逐镜例外</summary>
       <p className="muted">这些文字控制本镜策划。已采用的专业参数和工作台保留项优先。</p>
       {factKeys.map(f=>{
        const item=shot.exceptions[f],locked=plan.brief.facts[f]?.locked;
        function local(next?:StoryboardShot['exceptions'][typeof f]){
         const exceptions={...shot!.exceptions};if(next)exceptions[f]=next;else delete exceptions[f];shotPatch({exceptions});
        }
        return <div className="storyboard-exception" key={f}>
         <Field label={storyboardFacts[f]+'处理方式'} hint={locked?(item?'该项已锁定，请恢复继承。':'全组已锁定。'):undefined}>
          <select value={item?.mode??'inherit'} disabled={locked&&!item} onChange={e=>{
           const mode=e.target.value;local(mode==='set'?{mode:'set',text:''}:mode==='omit'?{mode:'omit'}:undefined);
          }}>
           <option value="inherit">继承全组</option><option value="set" disabled={locked}>本镜替换文字</option><option value="omit" disabled={locked}>本镜取消此建议</option>
          </select>
         </Field>
         {item?.mode==='set'&&<Field label={'本镜'+storyboardFacts[f]}><textarea value={item.text} disabled={locked} maxLength={storyboardTextLimits.fact} rows={2} onChange={e=>local({mode:'set',text:e.target.value})}/></Field>}
        </div>;
       })}
      </details>
      {(hasAdoptedEffect||shot.omitAdoptedEffect)&&<label className="check"><input type="checkbox" checked={!shot.omitAdoptedEffect}
       disabled={!!plan.brief.facts.effect?.locked&&!shot.omitAdoptedEffect}
       onChange={e=>shotPatch({omitAdoptedEffect:e.target.checked?undefined:true})}/>本镜沿用已采用的视觉特效</label>}
      <details open={shot.omit.length>0}>
       <summary>本镜参考选择</summary>
       <p className="muted">可取消继承本次已勾选的参考组。人物卡按全组选择沿用。</p>
       {refs.filter(r=>activeRefs.includes(r)||shot.omit.includes(r)).map(r=>
        <label className="check" key={r}><input type="checkbox" checked={!shot.omit.includes(r)} onChange={e=>shotPatch({omit:e.target.checked?shot.omit.filter(item=>item!==r):[...shot.omit,r]})}/>继承{storyboardRefs[r]}{!activeRefs.includes(r)&&'（全组未选）'}</label>)}
       {!activeRefs.length&&!shot.omit.length&&<p className="muted">当前没有可继承的画面或修改参考。</p>}
      </details>
     </fieldset>
     <div className="actions">
      <button type="button" className="button small" disabled={disabled||previewing} onClick={()=>void preview()}>{previewing?'编译中…':'预览本镜'}</button>
      {onShoot&&<button type="button" className="button small" disabled={disabled} onClick={()=>onShoot(shot.id)}>只拍本镜</button>}
      {prior&&onJob&&<button type="button" className="button small" onClick={()=>onJob(prior.id)}>查看{prior.snapshot.storyboard?.revision===plan.revision?'本镜':'上一版'}任务</button>}
     </div>
     {current?.error&&<p className="storyboard-error" role="alert">{current.error}</p>}
     {current?.data&&<section className="storyboard-preview" aria-label="有效预览">
      <h4>有效画幅 {current.data.ratio} · {current.data.identity||'无人物卡'}</h4>
      {!!current.data.owners.length&&<p className="muted">已采用专业设置　{current.data.owners.join('、')}</p>}
      <p className="muted">拟用参考　{current.data.referenceIds.length} 张</p>
      {!!current.data.referenceIds.length&&<ol className="storyboard-preview-refs">{current.data.referenceIds.map((id,index)=><li key={id+'-'+index}><AssetImage id={id} alt={assets.find(a=>a.id===id)?.name??'已选参考'}/><span>{assets.find(a=>a.id===id)?.name??'已选参考'}</span></li>)}</ol>}
      <div className="actions" aria-label="正文显示">
       <button type="button" className="button small" aria-pressed={!full} onClick={()=>setFull(false)}>精简镜头</button>
       <button type="button" className="button small" aria-pressed={full} onClick={()=>setFull(true)}>完整发送正文</button>
      </div>
      <pre className="prompt-record">{full?current.data.full:current.data.compact}</pre>
     </section>}
    </div>
   </div>
  </>}
  {fileError&&<p className="storyboard-error" role="alert">{fileError}</p>}
 </section>;
}

export function StoryboardRecord({snapshot,jobId,groupId}:{snapshot:Snapshot;jobId:string;groupId?:string}){
 const f=snapshot.storyboard;
 if(!f)return null;
 return <section className="detail-section" aria-label="冻结分镜">
  <h4>{f.brief.name} · 第 {f.position}/{f.total} 镜</h4>
  <dl className="metadata">
   <dt>用途</dt><dd>{f.shot.purpose}</dd><dt>计划版本</dt><dd>{f.revision}</dd>
   <dt>镜头 ID</dt><dd>{f.shot.id}</dd><dt>任务 ID</dt><dd>{jobId}</dd>
   {groupId&&<><dt>任务组 ID</dt><dd>{groupId}</dd></>}
  </dl>
  <details><summary>查看冻结镜头和连续性</summary><pre className="prompt-record">{storyboardDirection(snapshot,true)}</pre></details>
 </section>;
}
