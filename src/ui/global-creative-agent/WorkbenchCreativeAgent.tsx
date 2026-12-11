import {useLayoutEffect,useRef,useState} from 'react';
import type {AgentSession,Discussion,ReadResult} from '../../shared/global-agent';
import type {AgentTransactions} from '../../shared/global-agent-g2';
import type {InstalledAgentCalls,InstalledAgentOpen} from '../../shared/installed-agent';
import {rpc} from '../api';
import {DirectorSuggestionReview} from './DirectorSuggestionReview';
import {DirectorProfiles} from './DirectorProfiles';
import {CodexConsultation} from './CodexConsultation';
import {CreativeAgentPanel} from './CreativeAgentPanel';
import {conversationPort} from './conversationPort';
import {DirectorWorkspaceControls,useDirectorWorkspace} from './DirectorWorkspaceControls';

type PlanChoice={id:string;version:number;name:string};
type Connection={session:InstalledAgentOpen;binding:string};
const generationReason='助手生成暂不可用。当前没有可验证的报价及隔离通道。';

export function WorkbenchCreativeAgent({plans,contextKey,prepare,focusGeneration,onDraftAdvice,workbench=false}:{
  workbench?:boolean;onDraftAdvice?:(sessionId:string,entry:string)=>void;plans:readonly PlanChoice[];contextKey:string;prepare():Promise<void>;focusGeneration():void;
}){
  const [connection,setConnection]=useState<Connection>();
  const [choice,setChoice]=useState('');
  const [catalogue,setCatalogue]=useState(false);
  const [pending,setPending]=useState(false);
  const [notice,setNotice]=useState('');
  const [disconnected,setDisconnected]=useState(false);
  const plan=plans.find(item=>item.id===choice);
  const binding=JSON.stringify([contextKey,catalogue,plan?.id,plan?.version]);
  const current=useRef(binding);
  const inFlight=useRef<object|undefined>(undefined);
  const session=connection?.session;
  const workspace=useDirectorWorkspace(()=>{
    inFlight.current=undefined;
    setPending(false);
    setConnection(undefined);
    setDisconnected(false);
    if(session)void rpc('agent.close',{sessionId:session.sessionId}).catch(()=>{});
  });
  const stale=!!session&&connection?.binding!==binding;
  const connected=!!session&&!stale&&!disconnected&&!pending;

  useLayoutEffect(()=>{current.current=binding;},[binding]);
  useLayoutEffect(()=>()=>{inFlight.current=undefined;},[]);

  async function connect(){
    if(inFlight.current)return;
    const attempt={};
    inFlight.current=attempt;
    setNotice('');
    setPending(true);
    try{
      await prepare();
      const captured=current.current;
      if(inFlight.current!==attempt)return;
      const opened=await rpc<InstalledAgentOpen>('agent.open',{
        ...(catalogue?{catalogue:true}:{}),...(plan?{planId:plan.id}:{}),
      });
      if(inFlight.current!==attempt){
        void rpc('agent.close',{sessionId:opened.sessionId}).catch(()=>{});
        return;
      }
      if(current.current!==captured){
        void rpc('agent.close',{sessionId:opened.sessionId}).catch(()=>{});
        setNotice('建立会话时工作台已变化，请重新连接。');
        return;
      }
      setConnection({session:opened,binding:captured});
      setDisconnected(false);
      if(plan&&!opened.plan)setNotice('此摄影组合暂时没有可采用的配置。可继续讨论或查看原方案。');
    }catch(error){
      if(inFlight.current===attempt){
        setDisconnected(true);
        setNotice(error instanceof Error?error.message:'无法连接本地创作助手。');
      }
    }finally{
      if(inFlight.current===attempt){inFlight.current=undefined;setPending(false);}
    }
  }

  async function close(){
    if(!session||inFlight.current)return;
    const request={};
    inFlight.current=request;
    setPending(true);
    try{
      const closed=await rpc<InstalledAgentCalls['agent.close']['result']>('agent.close',{sessionId:session.sessionId});
      if(inFlight.current!==request)return;
      setConnection(undefined);
      setNotice(closed===true?'已结束本地会话。':'原会话已不可用。');
    }catch(error){
      if(inFlight.current===request)setNotice(error instanceof Error?error.message:'无法结束本地会话。');
    }finally{
      if(inFlight.current===request){inFlight.current=undefined;setPending(false);}
    }
  }

  const sessionId=session?.sessionId??'';
  const read:AgentSession['read']=request=>rpc('agent.read',{sessionId,request});
  const brief=session?.role?.brief;
  const detail=workspace.view?.preferences.items.find(item=>item.key==='detail')?.value;
  const localPort=conversationPort(read,({userText})=>rpc<ReadResult<Discussion>>('agent.discuss',{sessionId,userText}),{
    transactionPlan:session?.canApply?session.plan:undefined,
    consultationText:brief?(detail==='concise'?brief:[brief,...session?.role?.guidance??[]].join('\n\n')):'已识别为咨询。当前使用映作本地规则，可查看已获授权的范围与能力。',
  });
  const port={...localPort,async discuss(text:string,localReference?:string){
    const visit=workspace.selected.current;
    await workspace.archive('user',text+(localReference??''),visit);
    if(visit!==workspace.selected.current)return {ok:false as const,code:'STALE' as const,sessionId,scopeRevision:session?.scopeRevision??0};
    const result=await localPort.discuss(text);
    if(result.ok)await workspace.archive('assistant',result.data.text,visit);
    return result;
  }};
  const transaction=session?.canApply&&session.plan?{plan:session.plan,canCheck:!disconnected&&!pending,
    undo:{
      previewUndo:originalOperationId=>rpc<InstalledAgentCalls['agent.undoPreview']['result']>('agent.undoPreview',{sessionId,originalOperationId}),
      undo:(originalOperationId,{operationId,token})=>rpc<InstalledAgentCalls['agent.undoConfirm']['result']>('agent.undoConfirm',{sessionId,originalOperationId,operationId,token}),
      checkUndo:operationId=>rpc<InstalledAgentCalls['agent.undoCheck']['result']>('agent.undoCheck',{sessionId,operationId}),
    },
    port:{
    preview:(_plan,excluded)=>rpc<Awaited<ReturnType<AgentTransactions['preview']>>>('agent.preview',{sessionId,excluded}),
    confirm:({token,operationId})=>rpc<Awaited<ReturnType<AgentTransactions['apply']>>>('agent.confirm',{sessionId,token,operationId}),
    check:operationId=>rpc<Awaited<ReturnType<AgentTransactions['check']>>>('agent.check',{sessionId,operationId}),
  }} satisfies import('./PlanTransactionReview').ActivePlanTransaction:undefined;

  const review=connected&&<DirectorSuggestionReview key={sessionId} sessionId={sessionId} transaction={transaction}
    scopeRevision={session?.scopeRevision} workbench={workbench}/>;
  return <div className="workbench-creative-agent" data-presentation={workbench?'workbench':undefined}>
    <CreativeAgentPanel session={{sessionId,scopeRevision:session?.scopeRevision??0,connected,stale,
      scopeLabel:session?'已保存工作台 · 范围 '+session.scopeRevision:'当前工作台',connectionLabel:'本地规则'}}
      port={port} transaction={transaction} suggestCurrentPlan workbench={workbench} connectionPending={pending}
      suggestions={workbench?review:undefined} onOpenTools={workspace.enable}
      verifyAssetMention={assetRef=>read({tool:'read_asset',assetRef,purpose:'inspect'})}
      onExpand={()=>{workspace.enable();if(!pending&&(!session||workbench&&(stale||disconnected)))void connect();}}
      sessionControls={<>
        <DirectorWorkspaceControls workspace={workspace}/>
        <div className="creative-agent-composer">
          {plans.length>0?<label>摄影组合<select value={plan?.id??''} disabled={pending} onChange={event=>setChoice(event.target.value)}>
            <option value="">沿用当前生图配方</option>
            {plans.map(item=><option key={item.id} value={item.id}>{item.name} · v{item.version}</option>)}
          </select></label>:<p>方案库还没有可供选择的摄影组合。</p>}
          <label><input type="checkbox" checked={catalogue} disabled={pending}
            onChange={event=>setCatalogue(event.target.checked)}/> 允许本次会话搜索本地目录元数据</label>
        </div>
        {stale&&<p role="status">工作台内容或所选范围已变化。继续对话前请重新连接。</p>}
        {notice&&<p role="status">{notice}</p>}
        <div className="creative-agent-actions">
          <button type="button" className="button" disabled={pending} onClick={()=>void connect()}>
            {pending?'正在处理会话…':connected?'更新本地会话':'连接本地助手'}
          </button>
          {session&&<button type="button" className="button" disabled={pending} onClick={()=>void close()}>结束本地会话</button>}
          {connected&&onDraftAdvice&&<><button type="button" onClick={()=>onDraftAdvice(sessionId,'对话')}>与导演讨论创作草稿</button>
           <button type="button" onClick={()=>onDraftAdvice(sessionId,'建议')}>查看创作草稿建议</button></>}
          {!workbench&&review}
          <CodexConsultation/>
          <DirectorProfiles changed={()=>{setConnection(undefined);setDisconnected(true);}}/>
        </div>
        {connected&&session?.role&&<details><summary>{session.role.name} · v{session.role.version}</summary>
          <p>{session.role.ready?'本地只读能力已就绪':'所需本地读取能力未就绪'}</p>
          {session.role.brief&&<><h4>本地工作简报</h4><p>{session.role.brief}</p>{session.role.guidance?.map(text=><p key={text}>{text}</p>)}</>}
          <p>可用读取接口 · {session.role.readTools.join('、')||'无'}</p>
          {session.role.missingTools.length>0&&<p>未映射 · {session.role.missingTools.join('、')}</p>}
        </details>}
        {connected&&session?.planName&&<p>当前方案 {session.planName} · v{session.plan?.revision}</p>}
        {connected&&!!session?.unsupported.length&&<details>
          <summary>当前方案有 {session.unsupported.length} 项需在原配置器处理</summary>
          <ul>{session.unsupported.map((id,index)=><li key={id+':'+index}>{id}</li>)}</ul>
        </details>}
        {connected&&session?.plan&&!session.canApply&&<p role="status">本会话可讨论该方案。当前草稿或配置缺少可写映射。</p>}
        {connected&&session?.generation==='BLOCKED_MAPPING'&&<div className="creative-agent-task-gate">
          <p role="status">{generationReason}</p>
          <button type="button" className="text-button" onClick={focusGeneration}>查看工作台原生成入口</button>
        </div>}
      </>}/>
  </div>;
}
