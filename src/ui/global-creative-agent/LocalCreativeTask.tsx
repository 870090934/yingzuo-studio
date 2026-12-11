import {useId,useLayoutEffect,useRef,useState} from 'react';
import type {DiscussionPlan} from '../../shared/global-agent';
import {
  localChannel,type LocalAgentTasks,type PreparedTask,type TaskAttempt,type TaskGrant,type TaskReason,type TaskResult,type TaskView,
} from '../../shared/global-agent-g3';
import {jobStatusNames} from '../jobDetails';
import {TaskGrantDialog,TaskLimits,TaskReadback,type TaskField} from './TaskPresentation';
import type {AgentSessionView} from './view';

export type TaskAvailability =
  | {kind:'local';plan:DiscussionPlan;host:LocalAgentTasks;
      proposedGrant(prepared:PreparedTask):TaskGrant;confirm(grant:TaskGrant):Promise<TaskResult<TaskView>>}
  | {kind:'text-only';plan:DiscussionPlan;reason:string};

const reasons:Record<TaskReason,string>={
  DENIED:'宿主拒绝了这次操作，当前任务授权未覆盖该请求。',
  STALE:'方案或授权范围已变化。请重新读取。',
  LIMIT:'达到授权数量或合成预算上限，宿主未再提交。',
  BLOCKED_MAPPING:'宿主尚无这项能力的可用映射。',
  NOT_FOUND:'本次未找到原任务记录。',
  NO_IMAGE:'尚无可评片的有效图片。未生成视觉观察。',
  UNKNOWN:'结果待核对。请读取原任务。',
};
const actionNames:Record<TaskGrant['actions'][number],string>={generate:'生成',retry:'手动返工',review:'评片'};
const metered=(units:number)=>units+' 合成单位';
const samePlan=(a:PreparedTask['plan'],b:PreparedTask['plan'])=>
  a.id===b.id&&a.revision===b.revision&&a.digest===b.digest;
function matches(task:TaskView,prepared:PreparedTask){
  return task.taskId===prepared.taskId&&task.channel===localChannel&&samePlan(task.plan,prepared.plan);
}
function grantFields(prepared:PreparedTask,grant:TaskGrant):TaskField[]{
  return [
    {label:'方案版本',value:prepared.plan.id+' · 修订 '+prepared.plan.revision},
    {label:'授权范围',value:grant.scope.workspaceId+' · '+grant.scope.sessionId+' · 范围 r'+grant.scope.revision},
    {label:'执行通道',value:'本地合成 JobManager'},
    {label:'允许操作',value:grant.actions.map(action=>actionNames[action]).join('、')},
    {label:'镜头与产出上限',value:prepared.shots.length+' 镜 / '+grant.maxOutputs+' 张'},
    {label:'尝试上限',value:String(grant.maxAttempts)},
    {label:'额外返工上限',value:String(grant.maxExtraOutputs??0)},
    {label:'预算上限',value:metered(grant.costCeiling)},
    {label:'当前单镜报价',value:metered(prepared.unitCost)},
    {label:'授权参考',value:grant.assets.length?grant.assets.map(asset=>asset.id+' @ '+asset.revision).join('、'):'无参考图'},
    {label:'授权到期',value:new Date(grant.expiresAt).toLocaleString('zh-CN')},
  ];
}

type Review={binding:string;prepared:PreparedTask;grant:TaskGrant};
type Run=Review&{view?:TaskView;uncertain:boolean};
type Pending='prepare'|'start'|'read'|'reconcile'|'cancel'|'retry'|'review';

export function LocalCreativeTask({task,offered,session}:{task:TaskAvailability;offered:boolean;session:AgentSessionView}){
  const title=useId(),heading=useRef<HTMLHeadingElement>(null),readButton=useRef<HTMLButtonElement>(null);
  const binding=JSON.stringify([session.sessionId,session.scopeRevision,task.plan.id,task.plan.revision]);
  const current=useRef({binding,connected:session.connected});
  const inFlight=useRef<object|undefined>(undefined);
  const [review,setReview]=useState<Review>();
  const [run,setRun]=useState<Run>();
  const [dialog,setDialog]=useState(false);
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState<Pending>();
  const [evidence,setEvidence]=useState<Record<string,string[]>>({});
  useLayoutEffect(()=>{
    const previous=current.current;
    current.current={binding,connected:session.connected};
    if(previous.binding===binding&&previous.connected===session.connected)return;
    inFlight.current=undefined;
    setBusy(undefined);
    setDialog(false);
    if(previous.binding!==binding){
      setReview(undefined);
      setRun(undefined);
      setEvidence({});
      setNotice('授权范围或方案已变化。旧任务状态已隐藏。');
    }else if(!session.connected){
      setReview(undefined);
      setRun(old=>old?{...old,uncertain:true}:old);
      setNotice('本地连接中断。重连后请读取原任务。');
    }
  },[binding,session.connected]);
  useLayoutEffect(()=>()=>{inFlight.current=undefined;},[]);
  const shown=review?.binding===binding?review:undefined;
  const submitted=run?.binding===binding?run:undefined;
  const view=submitted?.view;
  if(!offered&&!submitted)return null;

  async function work(kind:Pending,action:(active:()=>boolean)=>Promise<void>){
    if(inFlight.current||!session.connected)return;
    const token={};
    inFlight.current=token;
    setBusy(kind);
    setNotice('');
    const active=()=>inFlight.current===token&&current.current.connected&&current.current.binding===binding;
    try{await action(active);}
    catch{
      if(active()){
        if(kind!=='prepare'&&kind!=='review')setRun(old=>old?{...old,uncertain:true}:old);
        setNotice(kind==='prepare'?'未能读取授权范围。可再次读取。':
          kind==='review'?'无法读取本次评片证据。':'连接结果未确认。请读取原任务。');
      }
    }finally{
      if(inFlight.current===token){inFlight.current=undefined;setBusy(undefined);}
    }
  }

  function prepare(){
    if(task.kind!=='local'||!offered||submitted||inFlight.current||!session.connected)return;
    setReview(undefined);
    void work('prepare',async active=>{
      const result=await task.host.prepare();
      if(!active())return;
      if(!result.ok){setNotice(reasons[result.reason]);return;}
      const prepared=result.value;
      if(prepared.scope.sessionId!==session.sessionId||prepared.scope.revision!==session.scopeRevision
        ||prepared.plan.id!==task.plan.id||prepared.plan.revision!==task.plan.revision||prepared.channel!==localChannel){
        setNotice(reasons.STALE);return;
      }
      const grant=task.proposedGrant(prepared);
      if(grant.taskId!==prepared.taskId||grant.scope.workspaceId!==prepared.scope.workspaceId
        ||grant.scope.sessionId!==prepared.scope.sessionId||grant.scope.revision!==prepared.scope.revision
        ||!samePlan(grant.plan,prepared.plan)||grant.channel!==localChannel||grant.unit!==prepared.unit){
        setNotice(reasons.STALE);return;
      }
      setReview({binding,prepared,grant});
    });
  }

  function begin(){
    if(task.kind!=='local'||!shown||!dialog||inFlight.current||submitted||!current.current.connected||current.current.binding!==binding)return;
    setDialog(false);
    setReview(undefined);
    setRun({...shown,uncertain:false});
    void work('start',async active=>{
      const result=await task.confirm(shown.grant);
      if(!active())return;
      if(result.ok&&matches(result.value,shown.prepared)){
        setRun({...shown,view:result.value,uncertain:false});
      }else if(!result.ok&&result.reason!=='UNKNOWN'){
        setRun(undefined);
        setNotice(reasons[result.reason]);
      }else{
        setRun({...shown,uncertain:true});
        setNotice(reasons.UNKNOWN);
      }
    });
  }

  function update(kind:'read'|'reconcile'|'cancel'|'retry',jobId?:string,control?:HTMLButtonElement){
    if(task.kind!=='local'||!submitted||inFlight.current||!session.connected||kind==='retry'&&submitted.uncertain)return;
    const op=submitted;
    if(kind==='cancel'&&control&&control.ownerDocument.activeElement===control)readButton.current?.focus();
    void work(kind,async active=>{
      const id=op.prepared.taskId;
      const result=kind==='read'?await task.host.read(id):kind==='cancel'?await task.host.cancel(id):
        kind==='reconcile'?await task.host.reconcile(id,jobId!):await task.host.retry(id,jobId!);
      if(!active())return;
      if(!result.ok){
        if(result.reason==='UNKNOWN')setRun({...op,uncertain:true});
        setNotice(result.reason==='NOT_FOUND'&&op.uncertain?reasons.NOT_FOUND+' 仍需核对原任务。':reasons[result.reason]);
        return;
      }
      if(matches(result.value,op.prepared)){
        const reconciled=kind==='reconcile'&&result.value.attempts.find(attempt=>attempt.jobId===jobId)?.status!=='interrupted';
        if((reconciled||kind==='retry')&&control&&control.ownerDocument.activeElement===control){
          control.closest('details')?.querySelector('summary')?.focus();
        }
        setRun({...op,view:result.value,uncertain:false});
      }else{setRun({...op,uncertain:true});setNotice(reasons.UNKNOWN);}
    });
  }

  function reviewResult(attempt:TaskAttempt){
    if(task.kind!=='local'||!submitted||submitted.uncertain||!submitted.grant.actions.includes('review'))return;
    const id=submitted.prepared.taskId;
    void work('review',async active=>{
      const result=await task.host.review(id,attempt.jobId);
      if(!active())return;
      if(!result.ok){
        if(result.reason==='NO_IMAGE')setEvidence(old=>({...old,[attempt.jobId]:[reasons.NO_IMAGE]}));
        else setNotice(reasons[result.reason]);
        return;
      }
      const image=result.value;
      if(image.jobId!==attempt.jobId||image.shotId!==attempt.shotId||!attempt.resultIds.includes(image.assetId)){
        setNotice(reasons.STALE);return;
      }
      setEvidence(old=>({...old,[attempt.jobId]:[
        '合成图片证据 '+image.assetId+' · '+image.width+' × '+image.height+' · 中心像素 RGB '+image.centerRGB.join(' / '),
        '镜头判据 '+image.planCriteria.purpose+' · '+image.planCriteria.focus,
        ...(image.planCriteria.continuity?['连续性要求 '+image.planCriteria.continuity]:[]),
        '结论 待人工复核',
        ...image.unknowns,
      ]}));
    });
  }

  const stopAvailable=view?.attempts.some(attempt=>!['done','failed','cancelled'].includes(attempt.status));
  const latestAttempts=new Map<string,TaskAttempt>();
  for(const attempt of view?.attempts??[]){
    const previous=latestAttempts.get(attempt.shotId);
    if(!previous||previous.attempt<attempt.attempt)latestAttempts.set(attempt.shotId,attempt);
  }
  const latestStatuses=[...latestAttempts.values()].map(attempt=>attempt.status);
  const taskStatus=view?.stopRequested?'已请求停止，请查看各镜原回执':latestStatuses.includes('interrupted')?'有分镜待核对':
    latestStatuses.length&&latestStatuses.every(status=>status==='done')?'全部分镜已完成':stopAvailable?'仍有分镜进行中':'已读取宿主任务状态';
  const fields:TaskField[]=view?[
    {label:'计划版本',value:view.plan.id+' · 修订 '+view.plan.revision},
    {label:'通道',value:'本地合成 JobManager'},
    {label:'任务尝试',value:view.attempts.length+' / '+view.maxAttempts},
    {label:'已回收结果与上限',value:view.attempts.reduce((total,attempt)=>total+attempt.resultIds.length,0)+' / '+view.maxOutputs},
    {label:'已提交 / 合成预算上限',value:metered(view.submittedUnits)+' / '+metered(view.costCeiling)},
    {label:'预留合成预算',value:metered(view.reservedUnits)},
    {label:'额外返工上限',value:String(view.maxExtraOutputs)},
  ]:[];
  const disconnected=!session.connected;
  return <section className="creative-task" aria-labelledby={title}>
    <h3 id={title} ref={heading} tabIndex={-1}>本地分镜任务</h3>
    {task.kind==='text-only'?<p role="status">{task.reason}</p>:<>
      {!submitted&&<button type="button" className="button" disabled={disconnected} aria-disabled={!!busy} onClick={prepare}>读取本地任务授权范围</button>}
      {shown&&<><TaskLimits fields={grantFields(shown.prepared,shown.grant)}/>
        <details><summary>查看冻结镜头（{shown.prepared.shots.length} 镜）</summary>
          <ol className="creative-task-shots">{shown.prepared.shots.map(shot=><li key={shot.id}>
            {shot.id} · {shot.purpose} · {shot.ratio} · 已选参考 {shot.referenceIds.length}
          </li>)}</ol>
        </details>
        <button type="button" className="button" disabled={disconnected||!!busy} onClick={()=>setDialog(true)}>核对并授权本地任务</button>
      </>}
      {submitted&&<>
        {submitted.uncertain&&<p role="status">任务结果待核对 · 原任务号 {submitted.prepared.taskId}</p>}
        {busy==='start'&&<p role="status">正在等待原任务提交回执 · 原任务号 {submitted.prepared.taskId}</p>}
        <div className="creative-agent-actions">
          <button ref={readButton} type="button" className="button" disabled={disconnected} aria-disabled={!!busy} onClick={()=>update('read')}>读取原任务状态</button>
          {stopAvailable&&!view?.stopRequested&&!submitted.uncertain&&<button type="button" className="button" disabled={disconnected} aria-disabled={!!busy}
            onClick={event=>update('cancel',undefined,event.currentTarget)}>请求停止任务</button>}
        </div>
      </>}
      {view&&<TaskReadback task={{id:view.taskId,status:taskStatus,
        fields,shots:view.attempts.map(attempt=>({
          id:attempt.shotId,jobId:attempt.jobId,label:jobStatusNames[attempt.status]+' · 尝试 '+attempt.attempt,
          fields:[
            {label:'原作业号',value:attempt.jobId},
            {label:'画幅',value:attempt.ratio},
            {label:'冻结参考',value:attempt.referenceIds.length?attempt.referenceIds.join('、'):'无'},
            {label:'宿主进度',value:attempt.stage||jobStatusNames[attempt.status]},
            ...(attempt.originalChannelId?[{label:'原通道任务号',value:attempt.originalChannelId}]:[]),
            {label:'回收图片',value:attempt.resultIds.length?attempt.resultIds.join('、'):'无'},
          ],
          evidence:evidence[attempt.jobId],
          actions:<div className="creative-agent-actions">
            {attempt.status==='interrupted'&&<button type="button" className="button" disabled={disconnected} aria-disabled={!!busy}
              onClick={event=>update('reconcile',attempt.jobId,event.currentTarget)}>核对原作业</button>}
            {submitted?.grant.actions.includes('review')&&<button type="button" className="button" disabled={disconnected||submitted.uncertain} aria-disabled={!!busy}
              onClick={()=>reviewResult(attempt)}>读取评片证据</button>}
            {attempt.status==='failed'&&view.maxExtraOutputs>0&&submitted?.grant.actions.includes('retry')&&!view.stopRequested&&
              !view.attempts.some(other=>other.shotId===attempt.shotId&&other.attempt>attempt.attempt)&&
              <button type="button" className="button" disabled={disconnected||submitted.uncertain} aria-disabled={!!busy}
                onClick={event=>update('retry',attempt.jobId,event.currentTarget)}>手动返工此镜</button>}
          </div>,
        })),notes:view.maxExtraOutputs===0?['本次授权没有额外返工额度。']:undefined}}/>}
      {busy&&busy!=='start'&&<p role="status">正在读取宿主结果…</p>}
      {notice&&<p role="status">{notice}</p>}
      {dialog&&shown&&<TaskGrantDialog review={{title:'方案 '+shown.prepared.plan.id,fields:grantFields(shown.prepared,shown.grant),
        notes:['合成预算只用于本地验证。']}} fallback={heading}
        onClose={()=>{setDialog(false);setNotice('已取消授权，未启动任务。');}} onConfirm={begin}/>}
    </>}
  </section>;
}
