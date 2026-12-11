import {useCallback,useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import type {FormEvent,ReactNode} from 'react';
import {Conversation} from './Conversation';
import {PlanTransactionReview,type ActivePlanTransaction} from './PlanTransactionReview';
import type {AssetSummary,DiscussionPlan,Page,ReadResult,VersionRef} from '../../shared/global-agent';
import {statusText,type Scope,type AgentSessionView,type AgentConversationPort,type AssetView,
  type AssetSearchTarget,type CapabilityView,type ConversationEntry} from './view';

type Props = {session:AgentSessionView; port:AgentConversationPort; transaction?:ActivePlanTransaction;
  task?:{plan:DiscussionPlan;render(offered:boolean,session:AgentSessionView):ReactNode};
  onExpand?:()=>void; onOpenTools?:()=>void; sessionControls?:ReactNode; suggestCurrentPlan?:boolean;
  workbench?:boolean; suggestions?:ReactNode; connectionPending?:boolean;
  verifyAssetMention?:(ref:VersionRef)=>Promise<ReadResult<AssetSummary>>};
type RequestKind = 'turn'|'capabilities'|'assets';
type Request = Scope & {id:number;kind:RequestKind};
type TranscriptEntry = Scope & ConversationEntry;
type VisibleRead<T> = Scope & {data:T};

function sameSession(a:Scope,b:Scope){return a.sessionId===b.sessionId;}
function sameScope(a:Scope,b:Scope){return sameSession(a,b)&&a.scopeRevision===b.scopeRevision;}

export function CreativeAgentPanel({session,port,transaction,task,onExpand,onOpenTools,sessionControls,suggestCurrentPlan=false,
 workbench=false,suggestions,connectionPending=false,verifyAssetMention}:Props){
  const regionId=useId(),titleId=useId(),inputId=useId(),queryId=useId(),targetId=useId();
  const opener=useRef<HTMLButtonElement>(null),title=useRef<HTMLHeadingElement>(null);
  const history=useRef<HTMLDivElement>(null);
  const transactionArea=useRef<HTMLDivElement>(null);
  const focusTransaction=useRef(false);
  const keepAtEnd=useRef(true);
  const active=useRef<Request|undefined>(undefined);
  const nextNumber=useRef(0);
  const latest=useRef(session);
  const [expanded,setExpanded]=useState(workbench);
  const advanced=useRef<HTMLDetailsElement>(null);
  const composerInput=useRef<HTMLTextAreaElement>(null);
  const [input,setInput]=useState('');
  const [entries,setEntries]=useState<TranscriptEntry[]>([]);
  const [query,setQuery]=useState('');
  const [assetTarget,setAssetTarget]=useState<AssetSearchTarget>('images');
  const [assets,setAssets]=useState<VisibleRead<Page<AssetView>&{query:string;target:AssetSearchTarget;page:number}>>();
  const [mention,setMention]=useState<VisibleRead<{ref:VersionRef;name:string}>>();
  const [capabilities,setCapabilities]=useState<VisibleRead<CapabilityView[]>>();
  const [working,setWorking]=useState<RequestKind>();
  const [notice,setNotice]=useState('');
  const [suggestion,setSuggestion]=useState<Scope&{planId:string;planRevision:number}>();

  const assetEpoch=useRef(0);
  const assetPort=useRef(port);
  useLayoutEffect(()=>{assetPort.current=port;},[port]);

  const hideAssetPage=useCallback(()=>{
    ++assetEpoch.current;
    setAssets(undefined);
    if(active.current?.kind==='assets'){
      active.current=undefined;
      setWorking(undefined);
    }
  },[]);
  useEffect(()=>{
    if(!expanded)return;
    const changed=(m:{portraitStudio?:number;event?:string;scope?:string})=>{
      if(m?.portraitStudio===1&&m.event==='changed'&&m.scope!=='draft')hideAssetPage();
    };
    const visibility=()=>{if(document.hidden)hideAssetPage();};
    const messages=globalThis.chrome?.runtime?.onMessage;
    messages?.addListener(changed);
    document.addEventListener('visibilitychange',visibility);
    return ()=>{
      messages?.removeListener(changed);
      document.removeEventListener('visibilitychange',visibility);
    };
  },[expanded,hideAssetPage]);

  // A grant can expire without a workspace change event. Recheck only the open result page.
  useEffect(()=>{
    if(!assets||!expanded||!session.connected||!sameScope(assets,session)||
       !assets.data.items.length&&assets.data.nextPage===null)return;
    const epoch=assetEpoch.current;
    let closed=false;
    const current=()=>!closed&&assetEpoch.current===epoch;
    const {query,target,page}=assets.data;
    const refresh=window.setTimeout(async()=>{
      if(!current())return;
      try{
        const result=await assetPort.current.searchAssets(target,query,page);
        if(!current())return;
        if(!result.ok||!sameScope(assets,result)){hideAssetPage();return;}
        setAssets({...assets,data:{...result.data,query,target,page}});
      }catch{if(current())hideAssetPage();}
    },2000);
    // A delayed recheck must not extend the lifetime of an old page.
    const expires=window.setTimeout(()=>{if(current())hideAssetPage();},4000);
    return ()=>{closed=true;window.clearTimeout(refresh);window.clearTimeout(expires);};
  },[assets,expanded,session.connected,session.sessionId,session.scopeRevision,hideAssetPage]);

  useLayoutEffect(()=>{
    const previous=latest.current;
    latest.current=session;
    if(!sameSession(previous,session)){
      if(!workbench||previous.sessionId)setInput('');
      setEntries([]);
      setQuery('');
    }else if(!sameScope(previous,session)){
      setEntries(items=>items.filter(item=>item.role==='user'));
    }
    if(!sameScope(previous,session)){
      setMention(undefined);
      active.current=undefined;
      setWorking(undefined);
      setCapabilities(undefined);
      hideAssetPage();
      setNotice(workbench&&!previous.sessionId?'':'授权范围已变化，旧助手结果已隐藏。');
    }else if(previous.connected&&!session.connected){
      active.current=undefined;
      setWorking(undefined);
      hideAssetPage();
      setNotice(session.stale?'':'本地会话已断开。恢复连接后可主动继续。');
    }else if(!previous.connected&&session.connected){
      setNotice('本地会话已恢复，可继续发送。');
    }
  },[session,hideAssetPage,workbench]);
  useEffect(()=>()=>{active.current=undefined;},[]);
  const visible=entries.filter(item=>sameSession(item,session)&&(item.role==='user'||!session.stale&&sameScope(item,session)));
  const conversationOffered=!!transaction&&visible.some(item=>item.role==='agent'&&item.reply.state==='configuration'
    &&item.reply.planRef?.id===transaction.plan.id&&item.reply.planRef.revision===transaction.plan.revision);
  const suggestionOffered=!!transaction&&!!suggestion&&!session.stale&&sameScope(suggestion,session)
    &&suggestion.planId===transaction.plan.id&&suggestion.planRevision===transaction.plan.revision;
  const offered=conversationOffered||suggestionOffered;
  const taskOffered=!!task&&visible.some(item=>item.role==='agent'&&item.reply.state==='needs-authorization'
    &&item.reply.planRef?.id===task.plan.id&&item.reply.planRef.revision===task.plan.revision);
  useLayoutEffect(()=>{
    if(expanded&&keepAtEnd.current&&history.current)history.current.scrollTop=history.current.scrollHeight;
  },[visible.length,expanded]);
  useLayoutEffect(()=>{
    if(!offered||!focusTransaction.current)return;
    focusTransaction.current=false;
    transactionArea.current?.querySelector('h3')?.focus();
  },[offered,suggestion]);

  function toggle(){
    if(expanded){
      hideAssetPage();
      setExpanded(false);
      opener.current?.focus();
    }else{setExpanded(true);onExpand?.();}
  }
  useLayoutEffect(()=>{if(expanded&&!workbench)title.current?.focus();},[expanded,workbench]);

  async function request<T>(kind:RequestKind,read:(token:Request)=>Promise<ReadResult<T>>,receive:(data:T,token:Request)=>void){
    if(active.current||!session.connected)return;
    const token:Request={sessionId:session.sessionId,scopeRevision:session.scopeRevision,id:++nextNumber.current,kind};
    active.current=token;
    setWorking(kind);
    setNotice('');
    const isCurrent=()=>active.current===token&&latest.current.connected&&sameScope(latest.current,token);
    try{
      const result=await read(token);
      if(!isCurrent())return;
      if(!sameSession(token,result)||result.ok&&!sameScope(token,result)){setNotice(statusText.STALE);return;}
      if(!result.ok){setNotice(statusText[result.code]);return;}
      receive(result.data,token);
    }catch{
      if(isCurrent())setNotice('本地请求未能完成。可按当前范围重新发起。');
    }finally{
      if(active.current===token){active.current=undefined;setWorking(undefined);}
    }
  }
  function send(){
    const text=input.trim();
    if(!text||active.current||!session.connected)return;
    keepAtEnd.current=true;
    const selected=mention&&sameScope(mention,session)?mention.data:undefined;
    void request('turn',async token=>{
      let localReference:string|undefined;
      if(selected&&verifyAssetMention){
        const current=await verifyAssetMention(selected.ref);
        if(!current.ok)return current;
        if(active.current!==token||!sameScope(token,current)||
          current.data.id!==selected.ref.id||current.data.revision!==selected.ref.revision)
          return {ok:false,code:'STALE',sessionId:token.sessionId,scopeRevision:token.scopeRevision};
        localReference='\n\n@'+current.data.name+'〔'+selected.ref.id+' · '+selected.ref.revision+' · 本地查看〕';
        if(text.length+localReference.length>12000){
          setNotice('消息和本地引用合计过长，请缩短消息。');
          return {ok:false,code:'BLOCKED_MAPPING',sessionId:token.sessionId,scopeRevision:token.scopeRevision};
        }
        setMention(undefined);
      }
      setInput('');
      setEntries(items=>[...items,{...token,id:'user-'+token.id,role:'user',text:text+(localReference??'')}]);
      return port.discuss(text,localReference);
    },(reply,token)=>setEntries(items=>[...items,{...token,id:'agent-'+token.id,role:'agent',reply}]));
  }
  function search(target:AssetSearchTarget,text:string,page=0){
    if(active.current||!session.connected)return;
    hideAssetPage();
    void request('assets',()=>port.searchAssets(target,text,page),(data,token)=>setAssets({...token,data:{...data,query:text,target,page}}));
  }
  function submit(event:FormEvent){
    event.preventDefault();
    send();
  }
  function stop(){
    if(!active.current)return;
    active.current=undefined;
    setWorking(undefined);
    setNotice('已停止等待本轮回复。迟到的结果将丢弃。');
  }
  function reviewSuggestion(){
    if(!transaction||!session.connected||session.stale)return;
    focusTransaction.current=true;
    setSuggestion({sessionId:session.sessionId,scopeRevision:session.scopeRevision,
      planId:transaction.plan.id,planRevision:transaction.plan.revision});
  }

  const permissionTools=<>
      <details className="creative-agent-capabilities">
        <summary>当前范围与能力</summary>
        <p>能力列表仅说明已知入口，查看具体数据仍需当前范围授权。</p>
        <button type="button" className="button" onClick={()=>void request('capabilities',()=>port.readCapabilities(),
          (data,token)=>setCapabilities({...token,data}))} disabled={!session.connected||!!working}>读取能力</button>
        {capabilities&&sameScope(capabilities,session)&&<ul>{capabilities.data.map(item=>
          <li key={item.id}>{item.name} · {item.availability}</li>
        )}</ul>}
      </details>
      <details className="creative-agent-capabilities" onToggle={event=>{if(!event.currentTarget.open)hideAssetPage();}}>
        <summary>查询授权资产</summary>
        <form className="creative-agent-composer" onSubmit={event=>{event.preventDefault();if(query.trim())search(assetTarget,query.trim());}}>
          <label htmlFor={targetId}>资产类型</label>
          <select id={targetId} value={assetTarget} disabled={!!working} onChange={event=>{
            setAssetTarget(event.target.value==='cards'?'cards':'images');
            hideAssetPage();
          }}><option value="images">图片与作品</option><option value="cards">人物卡</option></select>
          <label htmlFor={queryId}>名称、类型或标签</label>
          <input id={queryId} type="search" value={query} maxLength={200} onChange={event=>setQuery(event.target.value)}/>
          <div><button type="submit" className="button" disabled={!session.connected||!!working||!query.trim()}>搜索资产</button></div>
        </form>
        {expanded&&session.connected&&assets&&sameScope(assets,session)&&<>
          {assets.data.items.length===0?<p>当前范围没有匹配的资产。</p>:<ul aria-label="资产结果">
            {assets.data.items.map(asset=><li key={asset.key}><strong>{asset.name}</strong>
              <div>{asset.type} · {asset.detail}</div><div>版本 {asset.revision}</div>
              {verifyAssetMention&&asset.ref&&<button type="button" disabled={!!working} onClick={()=>{
                setMention({sessionId:session.sessionId,scopeRevision:session.scopeRevision,
                  data:{ref:asset.ref!,name:asset.name}});
                if(workbench&&advanced.current){advanced.current.open=false;composerInput.current?.focus();}
              }}>在本地对话引用</button>}
            </li>)}
          </ul>}
          <p>检索结果未加入生成参考。</p>
          {assets.data.nextPage!==null&&<button type="button" className="button" disabled={!session.connected||!!working}
            onClick={()=>search(assets.data.target,assets.data.query,assets.data.nextPage!)}>下一页资产</button>}
        </>}
      </details>
  </>;
  const messageInput=<textarea ref={composerInput} id={inputId} rows={workbench?1:2} placeholder={workbench?'输入创作消息':undefined} value={input} maxLength={12000} onChange={event=>setInput(event.target.value)} onKeyDown={event=>{
          if(event.key==='Enter'&&event.ctrlKey&&!event.nativeEvent.isComposing&&input.trim()){
            event.preventDefault();
            send();
          }
        }}/>;
  const sendControls=<div className="creative-agent-actions">
          {workbench&&!session.connected?<button className="button" type="button" disabled={connectionPending}
            onClick={onExpand}>{connectionPending?'连接中…':session.stale?'重新连接':'连接导演'}</button>:
           <button className="button" type="submit" disabled={!session.connected||!!working||!input.trim()}>发送</button>}
          {working&&<button className="button" type="button" onClick={stop}>停止等待</button>}
        </div>;
  return <section className="creative-agent">
    {!workbench&&<button ref={opener} type="button" className="button" aria-expanded={expanded} aria-controls={regionId} onClick={toggle}>
      {expanded?'收起创作助手':'展开创作助手'}
    </button>}
    <aside id={regionId} aria-labelledby={titleId} hidden={!expanded} className="creative-agent-panel" onKeyDown={event=>{
      if(event.key==='Escape'&&!event.nativeEvent.isComposing&&!(event.target instanceof Element&&event.target.closest('dialog'))){
        if(workbench){
          if(!advanced.current?.open||!advanced.current.contains(event.target as Node))return;
          event.preventDefault();event.stopPropagation();
          advanced.current.open=false;
          advanced.current.querySelector('summary')?.focus();
        }else{event.preventDefault();event.stopPropagation();toggle();}
      }
    }}>
      <header className={workbench?"yz-x-visually-hidden":"creative-agent-header"}>
        <h2 ref={title} id={titleId} tabIndex={-1}>创作助手</h2>
        {!workbench&&<button type="button" className="button" onClick={toggle}>收起侧栏</button>}
      </header>
      {!workbench&&<><p className="creative-agent-scope">{session.connected?session.connectionLabel??'本地合成会话':'未连接 · 工作台可继续使用'} · {session.scopeLabel}</p>
      {sessionControls}</>}
      {workbench?<details ref={advanced} className="director-advanced" onToggle={event=>{
        if(event.currentTarget.open)onOpenTools?.();
        else hideAssetPage();
      }}>
        <summary>{sessionControls?'导演设置':'授权范围'}</summary>
        <div className="director-advanced-body">{sessionControls}{permissionTools}</div>
      </details>:permissionTools}
      {suggestions}
      {suggestCurrentPlan&&transaction&&<section aria-label="导演建议">
        <h3>导演建议</h3>
        <button type="button" className="button" disabled={!session.connected||session.stale}
          onClick={reviewSuggestion}>查看当前方案的采用差异</button>
      </section>}
      <div ref={history} className="creative-agent-history" role="log" aria-label="会话记录" onScroll={event=>{
        const area=event.currentTarget;
        keepAtEnd.current=area.scrollHeight-area.clientHeight-area.scrollTop<24;
      }}>
        {workbench&&!session.connected&&!visible.length&&!notice&&<p className="director-dialogue-empty">
          {connectionPending?'正在连接本地导演…':session.stale?'当前工作台已变化，请重新连接导演。':'连接导演后可在这里讨论当前草稿。'}
        </p>}
        <Conversation entries={visible} workbench={workbench}/>
        {transaction&&<div ref={transactionArea}><PlanTransactionReview {...transaction} offered={offered} session={session}/></div>}
        {task?.render(taskOffered,session)}
      </div>
      <p role="status" className="creative-agent-status">{working==='turn'?'正在等待本地回复…':working?'正在读取当前范围…':notice}</p>
      <form onSubmit={submit} className={workbench?"creative-agent-composer director-input":"creative-agent-composer"}>
        <label className={workbench?'yz-x-visually-hidden':undefined} htmlFor={inputId}>创作消息</label>
        {mention&&sameScope(mention,session)&&<p>@{mention.data.name} · {mention.data.ref.id} · {mention.data.ref.revision} · 本地查看
          <button type="button" onClick={()=>setMention(undefined)}>移除此引用</button></p>}
        {workbench?<div className="director-input-line">{messageInput}{sendControls}</div>:<>{messageInput}{sendControls}</>}
      </form>
    </aside>
  </section>;
}
