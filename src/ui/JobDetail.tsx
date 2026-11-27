import {ArtStyleRecord} from './ArtStyleRecord';
import {StoryboardRecord} from './Storyboard';
import {LookFreezeDetails} from './portrait-look/LookFreezeDetails';
import {useEffect,useRef,useState} from 'react';
import type {AppState,Job} from '../shared/types';
import {ACTIVE_STATUSES} from '../shared/domain';
import {legacyPreserveSelection,normalizePreserveSelection} from '../shared/requirements';
import {AssetImage,Empty,Icon,ImageButton} from './common';
import {useImagePreview} from './ImagePreview';
import {dateLabel,rpc} from './api';
import {modeLabel} from './Controls';
import {JobProgress} from './JobProgress';
import {providerName} from './ProviderSwitch';
import {jobDisplayName,jobKindNames,jobPictures,jobStatusNames} from './jobDetails';
import {EVOLINK_MODELS,EVOLINK_DASHBOARD} from '../shared/evolink';
import {professionalJob,professionalResult} from './professional-reverse/client';
import {ProfessionalReverseResult} from './professional-reverse/Result';

type Props={state:AppState;jobId:string;notify:(text:string,error?:boolean)=>void;onStructure?:()=>void;onAsset:(id:string)=>void;
 prepareProfessionalDraft:()=>Promise<void>;onProfessionalApplied:()=>Promise<void>;onUseProfessionalPrompt:(job:Job,before:string)=>Promise<void>;
 onOpenProfessionalOwner:(id:string)=>void};
export function JobDetail({state,jobId,notify,onAsset,onStructure,prepareProfessionalDraft,onProfessionalApplied,onUseProfessionalPrompt,onOpenProfessionalOwner}:Props){
 const job=state.jobs.find(item=>item.id===jobId);const [selected,setSelected]=useState<string>();const [busy,setBusy]=useState(false);const root=useRef<HTMLDivElement>(null);const preview=useImagePreview();
 useEffect(()=>{const scroller=root.current?.closest<HTMLElement>('.modal-body');if(scroller)scroller.scrollTop=0;},[jobId]);
 if(!job)return <Empty icon="queue" title="这条任务已不在记录中">返回队列查看其他任务。</Empty>;
 const s=job.snapshot,pictures=jobPictures(job),current=pictures.find(p=>`${p.label}:${p.id}`===selected)??pictures[0],asset=state.assets.find(item=>item.id===current?.id);
 const preserve=normalizePreserveSelection(s.preserveFrom??legacyPreserveSelection(s.preserve));const reverseOnly=job.kind==='reverse';const active=ACTIVE_STATUSES.has(job.status);
 const professional=professionalJob(job),{professionalResult:result,professionalRaw}=professional?professionalResult(job):{};
 async function copy(text:string){try{await navigator.clipboard.writeText(text);notify('提示词已复制');}catch(e){notify((e as Error).message,true);}}
 async function openWeb(){try{await rpc('job.openWeb',{id:jobId});}catch(e){notify((e as Error).message,true);}}
 async function control(op:'job.cancel'|'job.reconcile'|'job.retry'){setBusy(true);try{await rpc(op,{id:jobId});}catch(e){notify((e as Error).message,true);}finally{setBusy(false);}}
 const promptSection=(title:string,text?:string)=>text?<section className="detail-section"><div className="section-heading"><h4>{title}</h4><button className="text-button" aria-label={`复制${title}`} onClick={()=>void copy(text)}><Icon name="copy" size={14}/>复制</button></div><pre className="prompt-record">{text}</pre></section>:null;
 return <div className="asset-detail job-detail" ref={root}>
  <div className="job-detail-visual">
   <div className="detail-image-wrap">{asset&&current?<><AssetImage id={current.id} full className="detail-image" alt={current.label}/><div className="image-measure">{current.label} · {asset.width} × {asset.height}</div></>:<Empty title={current?'图片已不在资料库中':'这次任务没有图片记录'}>{current?'任务设置和提示词仍保留在右侧。':'可以在右侧查看任务设置、提示词和执行状态。'}</Empty>}</div>
   {current&&<div className="job-picture-caption"><strong>{current.label}</strong>{current.instruction&&<p>{current.instruction}</p>}{asset?.deletedAt&&<span className="tag">图片在回收站中</span>}{asset&&<div className="actions"><button className="button small" aria-label="放大当前图片" onClick={event=>preview?.({id:asset.id,alt:current.label,opener:event.currentTarget})}><Icon name="search" size={14}/>放大图片</button><button className="text-button" aria-label="查看当前图片资料" onClick={()=>onAsset(asset.id)}>{current.result?'查看作品详情':'查看图片资料'}<Icon name="arrow" size={14}/></button></div>}</div>}
   {pictures.length>0&&<div className="job-reference-list" aria-label="任务图片">{pictures.map(picture=><ImageButton key={`${picture.label}:${picture.id}`} className="job-reference-button" aria-label={`查看${picture.label}`} aria-pressed={picture===current} onClick={()=>setSelected(`${picture.label}:${picture.id}`)}><AssetImage id={picture.id} alt={picture.label}/><span>{picture.label}</span></ImageButton>)}</div>}
  </div>
  <div className="detail-copy">
   <div className="detail-title"><div><span className="eyebrow">{jobDisplayName(job)} / {dateLabel(job.createdAt)}</span><h3>{s.identity?.name||state.assets.find(item=>item.id===s.sourceId)?.name||jobDisplayName(job)}</h3></div></div>
   <section className={`job-detail-status ${job.status}`} aria-label="任务执行状态"><div className={`job-stage ${job.status}`}><span className={active?'status-pulse':'status-dot'}/><strong>{jobStatusNames[job.status]}</strong></div><p>{job.stage}</p><JobProgress job={job}/><div className="actions">{result&&job.status==='done'&&<button className="button small" onClick={()=>{const section=root.current?.querySelector<HTMLElement>('.professional-reverse-result');section?.focus({preventScroll:true});section?.scrollIntoView({block:'start'});}}>定位专业反推结果</button>}{s.provider==='chatgpt'&&(job.nativeId||job.nativeReverseId)&&<button className="button small" onClick={()=>void openWeb()}>查看任务网页</button>}{(active||job.status==='interrupted')&&<button className="button small danger-text" aria-label="取消此任务" disabled={busy} onClick={()=>void control('job.cancel')}>取消此任务</button>}{job.status==='interrupted'&&<button className="button small" disabled={busy} onClick={()=>void control('job.reconcile')}>核对原任务</button>}{s.storyboard&&['failed','cancelled'].includes(job.status)&&<button className="button small" disabled={busy} onClick={()=>void control('job.retry')}>重试本镜</button>}</div>{job.error&&<div className="job-detail-error"><strong>失败或中断原因</strong><p>{job.error}</p></div>}</section>
   <LookFreezeDetails frozen={s.frozenLook}/>
   <ArtStyleRecord snapshot={s}/>
   <StoryboardRecord snapshot={s} jobId={job.id} groupId={job.groupId}/>
   <section className="detail-section"><h4>任务记录</h4><p className="muted">以下内容来自这次任务保存的设置。</p><dl className="metadata"><dt>生成通道</dt><dd>{providerName(reverseOnly&&s.provider==='evolink'&&!s.reverseModel?'codex':s.provider)}</dd><dt>创建时间</dt><dd>{dateLabel(job.createdAt)}</dd>{job.startedAt!==undefined&&<><dt>开始时间</dt><dd>{dateLabel(job.startedAt)}</dd></>}{job.finishedAt!==undefined&&<><dt>结束时间</dt><dd>{dateLabel(job.finishedAt)}</dd></>}
    {s.reverseModel&&<><dt>反推模型</dt><dd>Gemini 4 Neon</dd></>}{!reverseOnly&&s.provider==='evolink'&&s.evolink&&<><dt>API 模型</dt><dd>{EVOLINK_MODELS.find(m=>m.id===s.evolink?.model)?.label??s.evolink.model} · {s.evolink.resolution}{s.evolink.model==='gpt-image-2'?` · ${{low:'快速',medium:'标准',high:'精细'}[s.evolink.quality]}`:''}</dd></>}
    {job.evolinkReceipt&&<><dt>API 任务</dt><dd>{job.evolinkReceipt.taskId||'提交结果待核对'}</dd><dt>费用记录</dt><dd>{job.evolinkReceipt.chargedCredits!==undefined?`${job.evolinkReceipt.chargedCredits} 积分（已结算）`:job.evolinkReceipt.reservedCredits!==undefined?`预留 ${job.evolinkReceipt.reservedCredits} 积分，待结算`:'尚未返回结算信息'} <a href={EVOLINK_DASHBOARD} target="_blank" rel="noreferrer">控制台</a></dd></>}
    {!reverseOnly&&<><dt>创作操作</dt><dd>{s.operation==='edit'?'局部修改':s.parentCreationId?'继续创作':jobKindNames[job.kind]}</dd><dt>生图模式</dt><dd>{s.preparation?'仅加工当前样片':s.inputs?'按勾选参考':modeLabel(s.mode)}</dd><dt>画幅与方式</dt><dd>{s.ratio} · {s.batch==='series'?'拍一套':'多个版本'} · 第 {job.index+1} / {s.count} 张</dd>{s.operation!=='edit'&&<><dt>人物卡</dt><dd>{s.identity?.name||'未使用人物卡'}{s.identity?.versionId&&<small>三视图版本 {s.identity.versionId.slice(0,8)}</small>}</dd><dt>保留人物卡</dt><dd>{preserve.identity.join('、')||'无额外指定'}</dd><dt>保留参考图</dt><dd>{preserve.reference.join('、')||'无额外指定'}</dd></>}{s.modifications&&<><dt>希望修改</dt><dd className="modification-record">{s.modifications}</dd></>}</>}
    {s.reverseTemplate&&<><dt>反推方案</dt><dd>{s.reverseTemplate.name} · v{s.reverseTemplate.version}</dd></>}{!reverseOnly&&s.operation!=='edit'&&s.template&&<><dt>继续方案</dt><dd>{s.template.name} · v{s.template.version}</dd></>}
   </dl>{!reverseOnly&&<p className="requirements-note">图片列表按任务设置显示；失败任务的图片不代表已全部传入生图。{!s.inputs&&s.mode==='prompt'?'样片用于查看或反推，不传入生图。':''}{s.operation==='edit'?'局部修改只使用当前底图和本次修改参考。':''}</p>}</section>
   {!reverseOnly&&!!s.modificationReferences?.length&&<section className="detail-section"><h4>修改参考与用途</h4><dl className="metadata">{s.modificationReferences.map((reference,index)=><div className="job-modification-purpose" key={`${reference.assetId}:${index}`}><dt>修改参考 {index+1}</dt><dd>{reference.instruction||'旧记录未填写用途'}</dd></div>)}</dl></section>}
   {s.bodyTemplate&&promptSection(`身材模板 · ${s.bodyTemplate.name}（v${s.bodyTemplate.version}）`,s.bodyTemplate.instruction)}
   {s.preparation&&<p className="muted">加工冻结版本 {s.preparation.version} · 仅本次样片</p>}
   {s.preparation&&promptSection('本次固定输出提示词',s.preparation.instruction)}
   {!reverseOnly&&!s.preparation&&promptSection(s.generationRecipe?`生图配方 · ${s.generationRecipe.name}（v${s.generationRecipe.version}）`:'提交的画面配方',s.prompt)}
   {!reverseOnly&&s.inputs?.includePanelPrompt&&promptSection('主面板提示词（补充细节）',s.panelPrompt)}
   {!reverseOnly&&s.inputs?.useExtraPrompt&&promptSection('生图附加提示词',s.generationExtraPrompt)}
   {result&&job.status==='done'&&<ProfessionalReverseResult key={job.id} jobId={job.id} result={result}
    currentSource={!!s.sourceId&&state.draft.sourceId===s.sourceId} currentPrompt={state.draft.prompt??''}
    prepareDraft={prepareProfessionalDraft} onApplied={onProfessionalApplied}
    onUsePrompt={before=>onUseProfessionalPrompt(job,before)} onOpenOwner={onOpenProfessionalOwner} notify={notify}/>}
   {professionalRaw&&!result&&job.status==='failed'&&<details className="job-template-record">
    <summary>查看本次原始分析响应</summary>{promptSection('原始分析响应',professionalRaw)}
   </details>}
   {promptSection('反推结果',job.reversePrompt)}{job.analysis&&onStructure&&<button className="button small" onClick={onStructure}>查看画面结构</button>}
   {!reverseOnly&&promptSection('生图指令（任务记录）',job.effectivePrompt)}
   {s.template&&<details className="job-template-record"><summary>查看当时的继续方案</summary><p>{s.template.id} · v{s.template.version}</p>{promptSection('冻结的继续方案指令',s.template.instruction)}</details>}
   {s.reverseTemplate&&<details className="job-template-record"><summary>查看当时的反推方案</summary><p>{s.reverseTemplate.id} · v{s.reverseTemplate.version}</p>{promptSection('反推方案指令',s.reverseTemplate.instruction)}</details>}
  </div>
 </div>;
}
