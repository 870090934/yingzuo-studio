import {useEffect,useRef,useState} from 'react';
import {downloadAsset,rpc,upload} from '../api';
import {useImagePreview} from '../ImagePreview';
import {directorImageIntent,directorReferenceIntent} from '../../shared/director-image';
import {AssetImage} from '../common';
import {directorChatBudgets,directorChatEfforts,directorChatImageLimit,directorChatOperation,directorPromptTransferIntent,
 type DirectorChatRead,type DirectorChatReference,type DirectorChatRequest,type DirectorChatSettings,type DirectorChatStart} from '../../shared/director-chat';
import {directorReasoningModels} from '../../shared/director-models';
import {directorWorkspaceOperation,type DirectorMessage,type DirectorWorkspaceReceipt,type DirectorWorkspaceView} from '../../shared/director-workspace';
import {useDirectorWorkspace} from './DirectorWorkspaceControls';
import {DirectorChatMessage} from './DirectorChatMessage';
import {DirectorBusinessCard,DirectorToolLog} from './DirectorBusinessCard';

const call=<T,>(request:DirectorChatRequest)=>rpc<T>(directorChatOperation,{request});
const selectionKey='yingzuo.director.current-chat';
const key=(item:DirectorChatReference)=>item.kind+':'+item.id;
const errorText=(error:unknown)=>error instanceof Error?error.message:'无法完成导演对话操作';
const binding=({kind,id,revision}:DirectorChatReference)=>({kind,id,revision});
type Edit={op:'edit'|'regenerate';message:DirectorMessage};
function initialSelection(){
 try{
  const parsed=JSON.parse(sessionStorage.getItem(selectionKey)??'null');
  if(parsed&&(parsed.projectId===null||typeof parsed.projectId==='string')&&
     (parsed.conversationId===undefined||typeof parsed.conversationId==='string'))
   return {projectId:parsed.projectId as string|null,conversationId:parsed.conversationId as string|undefined};
 }catch{/* An older browser session may not have a selection. */}
 return {projectId:null};
}

export function DirectorChat({prepare,contextKey,view,onOpenAsset,onRelations}:{prepare:()=>Promise<void>;contextKey:string;
 view?:DirectorChatStart['view'];onOpenAsset?:(id:string)=>void;onRelations?:(id:string)=>void}){
 const workspace=useDirectorWorkspace(()=>{},initialSelection);
 const {selection}=workspace;
 const [read,update]=useState<DirectorChatRead>();
 const [text,setText]=useState('');
 const [selectedMedia,setSelectedMedia]=useState<string>();
 const openImage=useImagePreview();
 const [refs,setRefs]=useState<DirectorChatReference[]>([]);
 const [images,setImages]=useState<DirectorChatReference[]>([]);
 const [consent,setConsent]=useState(false);
 const [pending,setPending]=useState(false);
 const [uploading,setUploading]=useState(false);
 const [notice,setNotice]=useState('');
 const [edit,setEdit]=useState<Edit>();
 const [drawer,setDrawer]=useState<'history'|'settings'>();
 const [historyQuery,setHistoryQuery]=useState('');
 const [searchResults,setSearchResults]=useState<DirectorWorkspaceView>();
 const [settings,setSettings]=useState<DirectorChatSettings>();
 const [settingsDraft,editSettings]=useState<DirectorChatSettings>();
 const [rename,setRename]=useState<string>();
 const [referenceQuery,setReferenceQuery]=useState<string>();
 const [referenceFocus,setReferenceFocus]=useState(0);
 const [matches,setMatches]=useState<DirectorChatReference[]>([]);
 const [currentContext,setCurrentContext]=useState<DirectorChatReference[]>([]);
 const preview=useRef<HTMLDivElement>(null),composer=useRef<HTMLTextAreaElement>(null),input=useRef<HTMLInputElement>(null);
 const sendLock=useRef(false),fileLock=useRef(false),keepAtEnd=useRef(true);
 const current=read?.conversation.id===selection.conversationId?read:undefined;
 const active=current?.active,blocked=pending||workspace.busy||!!workspace.pending;
 const locked=blocked||!!active;
 async function reviewAsset(id:string){
  if(locked||uploading||images.length>=directorChatImageLimit&&!images.some(item=>item.id===id))
   throw Error('请先完成当前操作或移除一张对话附件');
  const {reference}=await call<{reference:DirectorChatReference}>({op:'asset',id});
  if(!reference.canAttach)throw Error('这张成片没有对话图片发送权限');
  setImages(previous=>previous.some(item=>item.id===id)?previous:[...previous,reference]);
  setConsent(false);
  setText(previous=>[previous,'请按原任务指令、保留项和有权限查看的参考图验收附件成片。先核对作品来源和实用参考，区分肉眼能确认的偏差和资料不足的项目，再提出可审阅的局部修改建议。'].filter(Boolean).join('\n\n'));
  composer.current?.focus();
 }

 useEffect(()=>{workspace.enable();void call<DirectorChatSettings>({op:'settings'}).then(setSettings).catch(e=>setNotice(errorText(e)));},[]);
 useEffect(()=>{
  sessionStorage.setItem(selectionKey,JSON.stringify(selection));
  setRename(undefined);
  if(!selection.conversationId){update(undefined);return;}
  let alive=true,timer:number|undefined,reading=false,refreshPending=false,activeId:string|undefined;
  const target={projectId:selection.projectId,conversationId:selection.conversationId};
  function schedule(delay:number){
   if(!alive||document.visibilityState==='hidden')return;
   window.clearTimeout(timer);timer=window.setTimeout(()=>void poll(),delay);
  }
  async function poll(force=false){
   if(!alive||document.visibilityState==='hidden')return;
   window.clearTimeout(timer);
   if(reading){refreshPending||=force;return;}
   reading=true;
   try{
    if(activeId&&!force){
     const activity=await call<DirectorChatRead['active']|null>({op:'poll',...target,turnId:activeId});
     if(!alive)return;
     if(activity){
      update(previous=>previous?.active?.id===activity.id&&JSON.stringify(previous.active)!==JSON.stringify(activity)?
       {...previous,active:activity}:previous);
      schedule(280);return;
     }
    }
    const next=await call<DirectorChatRead>({op:'read',...target});
    if(!alive)return;
    activeId=next.active?.id;
    update(previous=>{
     if(previous?.conversation.id!==next.conversation.id)return next;
     if(previous.conversation.revision>next.conversation.revision)return previous;
     return previous.conversation.revision===next.conversation.revision?{...next,messages:previous.messages}:next;
    });
    const imageRunning=Object.values(next.imageJobs??{}).some(job=>['queued','loading','generating'].includes(job.status));
    if(activeId||imageRunning)schedule(activeId?280:700);
   }catch(error){
    if(alive){setNotice(errorText(error));schedule(5000);}
   }finally{
    reading=false;
    if(refreshPending){refreshPending=false;void poll(true);}
   }
  }
  const changed=(message:{portraitStudio?:number;event?:string;id?:string})=>{
   if(message?.portraitStudio===1&&message.event==='director-chat-changed'&&(!message.id||message.id===target.conversationId))void poll(true);
  };
  const visibility=()=>{if(document.visibilityState==='hidden')window.clearTimeout(timer);else void poll(true);};
  const events=globalThis.chrome?.runtime?.onMessage;
  events?.addListener(changed);document.addEventListener('visibilitychange',visibility);
  void poll();
  return()=>{alive=false;window.clearTimeout(timer);events?.removeListener(changed);document.removeEventListener('visibilitychange',visibility);};
 },[selection]);
 useEffect(()=>{
  if(drawer!=='history'||!historyQuery.trim()){setSearchResults(undefined);return;}
  let live=true;
  const timer=window.setTimeout(()=>{
   void rpc<DirectorWorkspaceView>(directorWorkspaceOperation,{request:{op:'list',projectId:selection.projectId,query:historyQuery.trim()}})
    .then(view=>{if(live)setSearchResults(view);}).catch(error=>{if(live)setNotice(errorText(error));});
  },160);
  return()=>{live=false;window.clearTimeout(timer);};
 },[drawer,selection.projectId,historyQuery]);
 useEffect(()=>{
  if(referenceQuery===undefined)return;
  let live=true;
  setMatches([]);
  setReferenceFocus(0);
  const timer=window.setTimeout(()=>{
   void call<{current:DirectorChatReference[];matches:DirectorChatReference[]}>({op:'context',query:referenceQuery})
    .then(context=>{if(live){setMatches(context.matches);setCurrentContext(context.current);}})
    .catch(error=>{if(live)setNotice(errorText(error));});
  },140);
  return()=>{live=false;window.clearTimeout(timer);};
 },[referenceQuery,contextKey]);
 useEffect(()=>{
  if(!preview.current||!keepAtEnd.current)return;
  preview.current.scrollTop=preview.current.scrollHeight;
 },[current?.messages.length,active?.text,current?.actions?.length,selection]);

 function clearComposer(){
  setText('');setImages([]);setRefs([]);setConsent(false);setEdit(undefined);setReferenceQuery(undefined);
 }
 function switchConversation(conversationId?:string,projectId=selection.projectId){
  update(undefined);workspace.select({projectId,conversationId});setDrawer(undefined);setNotice('');
  clearComposer();setSelectedMedia(undefined);keepAtEnd.current=true;
 }
 function newConversation(){
  if(blocked)return;
  void workspace.act({op:'create-conversation',projectId:selection.projectId,title:'新对话',operationId:crypto.randomUUID()},
   receipt=>switchConversation(receipt.entityId));
 }
 async function attach(files:File[]){
  if(fileLock.current||locked||!files.length)return;
  if(files.length+images.length>directorChatImageLimit){setNotice('每轮最多附 '+directorChatImageLimit+' 张图片');return;}
  if(files.some(file=>!/^image\/(?:png|jpeg|webp)$/.test(file.type)||file.size>20*1024*1024)){
   setNotice('请选择 20 MiB 以内的 PNG、JPEG 或 WebP 图片');return;
  }
  const visit=workspace.selected.current;
  fileLock.current=true;setUploading(true);setNotice('');
  try{
   for(const file of files){
    const id=await upload(file,'导演对话图片',false);
    const {reference}=await call<{reference:DirectorChatReference}>({op:'asset',id});
    if(visit!==workspace.selected.current)return;
    setImages(former=>former.some(item=>key(item)===key(reference))?former:[...former,reference]);
   }
   setConsent(false);
  }catch(error){setNotice(errorText(error));}
  finally{fileLock.current=false;setUploading(false);}
 }
 function pickReference(item:DirectorChatReference,asImage:boolean){
  if(asImage){
   if(!item.canAttach||images.length>=directorChatImageLimit)return;
   if(!images.some(image=>key(image)===key(item)))setImages([...images,item]);
   setConsent(false);
  }else{
   if(refs.length>=12)return;
   if(!refs.some(ref=>key(ref)===key(item)))setRefs([...refs,item]);
  }
  setText(value=>value.replace(/@[^@\n]*$/,''));
  setReferenceQuery(undefined);composer.current?.focus();
 }
 function editMessage(action:Edit){
  if(locked)return;
  setEdit(action);setText(action.message.text);setRefs(action.message.references??[]);
  setImages(action.message.images??[]);setConsent(false);setReferenceQuery(undefined);
  composer.current?.focus();
 }
 const localImagePlacement=!edit&&!directorPromptTransferIntent(text)&&directorReferenceIntent(text)?.place===true;
 const needsImageConsent=images.length>0&&!consent&&!localImagePlacement;
 async function send(){
  if(sendLock.current||locked||fileLock.current||needsImageConsent||!text.trim()&&!images.length)return;
  if(selection.conversationId&&!current){setNotice('请先等当前对话读取完成');return;}
  const visit=workspace.selected.current;
  const request:DirectorChatStart={op:edit?.op??'send',operationId:crypto.randomUUID(),text,
   references:refs.map(binding),images:images.map(binding),sendImages:consent,...(view?{view}:{}),
   ...(selectedMedia?{mediaAssetId:selectedMedia}:{}),
   ...(edit?{messageId:edit.message.id}:{}),
   ...(current?{target:{projectId:current.conversation.projectId,conversationId:current.conversation.id,
    expectedRevision:current.conversation.revision}}:{projectId:selection.projectId})};
  sendLock.current=true;setPending(true);setNotice('');
  function accept(result:DirectorChatRead){
   if(visit!==workspace.selected.current)return;
   if(result.conversation.id!==selection.conversationId)workspace.select({projectId:result.conversation.projectId,conversationId:result.conversation.id});
   update(result);keepAtEnd.current=true;clearComposer();
   void workspace.reload().catch(error=>setNotice(errorText(error)));
  }
  try{
   if(directorPromptTransferIntent(text)||!directorImageIntent(text))await prepare();
   if(visit!==workspace.selected.current)return;
   try{accept(await call<DirectorChatRead>(request));}
   catch(error){
    const projectId=request.target?.projectId??request.projectId??null;
    const receipt=await rpc<DirectorWorkspaceReceipt|null>(directorWorkspaceOperation,
     {request:{op:'check',projectId,operationId:request.operationId}}).catch(()=>null);
    if(!receipt?.entityId)throw error;
    accept(await call<DirectorChatRead>({op:'read',projectId,conversationId:receipt.entityId}));
   }
  }catch(error){if(visit===workspace.selected.current)setNotice(errorText(error));}
  finally{sendLock.current=false;setPending(false);}
 }
 async function stop(){
  if(!active||!current)return;
  const visit=workspace.selected.current,{id,projectId}=current.conversation;
  try{
   const result=await call<DirectorChatRead>({op:'stop',conversationId:id,projectId,turnId:active.id});
   if(visit===workspace.selected.current)update(result);
  }catch(error){if(visit===workspace.selected.current)setNotice(errorText(error));}
 }
 function saveSettings(){
  if(!settingsDraft||blocked)return;
  setPending(true);
  void call<DirectorChatSettings>({op:'save-settings',settings:settingsDraft}).then(saved=>{
   setSettings(saved);setDrawer(undefined);setNotice('对话设置已保存');
  }).catch(error=>setNotice(errorText(error))).finally(()=>setPending(false));
 }
 function saveName(){
  if(!current||!rename?.trim()||locked)return;
  const {id,projectId,revision}=current.conversation;
  const title=rename.trim();
  void workspace.act({op:'rename',projectId,conversationId:id,expectedRevision:revision,
   title,operationId:crypto.randomUUID()},receipt=>{
   const nextRevision=receipt.revision;
   update(previous=>previous?.conversation.id===id&&nextRevision!==undefined&&previous.conversation.revision<nextRevision
    ?{...previous,conversation:{...previous.conversation,title,revision:nextRevision}}:previous);
   setRename(undefined);
  });
 }
 async function imageCommand(messageId:string,operation:'replace'|'cancel'|'reconcile'){
  if(!current||pending)return;
  const visit=workspace.selected.current;
  const scope={messageId,projectId:current.conversation.projectId,conversationId:current.conversation.id};
  setNotice('');setPending(true);
  try{
   const next=await call<DirectorChatRead>(operation==='replace'?{...scope,op:'image-replace'}:{...scope,op:'image-control',operation});
   if(visit===workspace.selected.current)update(next);
  }catch(error){if(visit===workspace.selected.current)setNotice(errorText(error));}
  finally{setPending(false);}
 }
 const list=(historyQuery.trim()?searchResults:workspace.view)?.conversations??[];
 const messages=current?.messages??[];
 const lastBudget=active?.budget??messages.at(-1)?.budget;
 const context=active?.context??messages.at(-1)?.context;
 let previousUser:DirectorMessage|undefined;
 return <section className="director-chat" aria-label="导演对话"
  onDragOver={event=>{if(event.dataTransfer.types.includes('Files'))event.preventDefault();}}
  onDrop={event=>{if(event.dataTransfer.files.length){event.preventDefault();void attach(Array.from(event.dataTransfer.files));}}}>
  <header className="director-chat-header">
   <strong title={current?.conversation.title}>{current?.conversation.title??'新对话'}</strong>
   <div>
    <button type="button" onClick={newConversation} disabled={blocked}>新建</button>
    <button type="button" aria-expanded={drawer==='history'} onClick={()=>setDrawer(drawer==='history'?undefined:'history')}>历史</button>
    <button type="button" aria-expanded={drawer==='settings'} onClick={()=>{editSettings(settings);setDrawer(drawer==='settings'?undefined:'settings');}}>设置</button>
   </div>
  </header>
  {drawer==='history'&&<aside className="director-chat-drawer" aria-label="历史会话">
   <label>项目<select aria-label="会话项目" value={selection.projectId??''} disabled={blocked} onChange={event=>{
    workspace.select({projectId:event.target.value||null});setHistoryQuery('');setSearchResults(undefined);clearComposer();
   }}>
    <option value="">未归类</option>{workspace.view?.projects.map(project=><option key={project.id} value={project.id}>{project.name}</option>)}
   </select></label>
   <input aria-label="搜索历史" placeholder="搜索标题或消息" type="search" value={historyQuery} maxLength={120} onChange={event=>setHistoryQuery(event.target.value)}/>
   <ul>{[...list].reverse().map(item=><li key={item.id}>
    <button type="button" disabled={blocked} aria-current={item.id===selection.conversationId} onClick={()=>switchConversation(item.id)}>{item.title}</button>
   </li>)}</ul>
   {!list.length&&<p>{historyQuery.trim()?'没有匹配的会话':'还没有保存的对话'}</p>}
   {current&&(rename!==undefined?<div>
    <input aria-label="新会话名称" value={rename} maxLength={100} onChange={event=>setRename(event.target.value)}
     onKeyDown={event=>{
      if(event.key==='Enter'&&!event.nativeEvent.isComposing&&event.nativeEvent.keyCode!==229)saveName();
     }}/>
    <button type="button" disabled={locked||!rename.trim()} onClick={saveName}>保存名称</button>
   </div>:<button type="button" disabled={locked} onClick={()=>setRename(current.conversation.title)}>重命名当前对话</button>)}
   {workspace.pending&&<button type="button" disabled={workspace.busy} onClick={()=>void workspace.check()}>核对上次操作</button>}
  </aside>}
  {drawer==='settings'&&settingsDraft&&<div role="form" className="director-chat-drawer" aria-label="对话设置">
   <label>对话模型<select value={settingsDraft.model??''} onChange={event=>editSettings({...settingsDraft,model:(event.target.value||null) as DirectorChatSettings['model']})}>
    <option value="">Codex 默认模型</option>{directorReasoningModels.map(item=><option key={item}>{item}</option>)}
   </select></label>
   <label>推理强度<select value={settingsDraft.effort} onChange={event=>editSettings({...settingsDraft,effort:event.target.value as DirectorChatSettings['effort']})}>
    {directorChatEfforts.map((item,index)=><option key={item} value={item}>{['低','中','高'][index]}</option>)}
   </select></label>
   <label title="限制映作发送的正文、历史和资料。模型通道的基础指令另行统计。">映作上下文预算<select value={settingsDraft.budget} onChange={event=>editSettings({...settingsDraft,budget:Number(event.target.value) as DirectorChatSettings['budget']})}>
    {directorChatBudgets.map(value=><option key={value}>{value}</option>)}
   </select></label>
   <label>补充系统提示词<textarea rows={5} value={settingsDraft.instructions} maxLength={4000}
    onChange={event=>editSettings({...settingsDraft,instructions:event.target.value})}/></label>
   <label className="director-chat-check" title="对话可随消息发送当前工作台的相关文字资料"><input type="checkbox" checked={settingsDraft.includeWorkbench}
    onChange={event=>editSettings({...settingsDraft,includeWorkbench:event.target.checked})}/>感知工作台资料</label>
   <label className="director-chat-check" title="仅在本轮需要视觉分析时发送已获准的工作台图片">
    <input type="checkbox" checked={settingsDraft.autoImages!==false}
     onChange={event=>editSettings({...settingsDraft,autoImages:event.target.checked})}/>按需自动读取并发送工作台图片
   </label>
   <label className="director-chat-check" title="仅保存对话规划草稿，实际工作台改动和任务仍逐次确认">
    <input type="checkbox" checked={settingsDraft.autoSavePlans===true}
     onChange={event=>editSettings({...settingsDraft,autoSavePlans:event.target.checked})}/>预授权保存规划草稿（L2）</label>
   <button type="button" disabled={blocked} onClick={saveSettings}>保存对话设置</button>
  </div>}
  {settings&&<details className="director-chat-context">
   <summary>{settings.includeWorkbench?'工作台感知开启':'工作台感知关闭'} · {settings.includeWorkbench&&settings.autoImages!==false?'自动图片开启':'自动图片关闭'}
    {context?.images.length?' · 本轮图片 '+context.images.length:''}
   </summary>
   <div>
    <small>{context?.version?'本轮工作台版本 '+context.version.slice(0,12):'发送时读取当前工作台'}</small>
    <p>本轮读取配置 {context?.modules.join('、')||'暂无记录'}</p>
    <p>本轮图片 {context?.images.map(image=>image.name+(image.roles?.length?'（'+image.roles.join('、')+'）':'')).join('、')||'暂无记录'}</p>
    <p>主动引用 {(refs.length?refs:messages.filter(message=>message.role==='user').at(-1)?.references??[]).map(item=>item.name).join('、')||'无'}</p>
   </div>
  </details>}
  <div className="director-chat-history" ref={preview} role="log" aria-label="会话记录" aria-live="off" onScroll={event=>{
   const node=event.currentTarget;keepAtEnd.current=node.scrollHeight-node.clientHeight-node.scrollTop<28;
  }}>
   {!messages.length&&!active&&<p className="director-dialogue-empty">{selection.conversationId&&!current?'正在读取对话…':'问问导演这张图怎么拍，或发一张图片一起看。'}</p>}
   {messages.map(message=>{
    if(message.role==='user')previousUser=message;
    const retry=previousUser,media=message.imageJobId?current?.imageJobs?.[message.imageJobId]:undefined;
    const working=media&&['queued','loading','generating'].includes(media.status);
    return <DirectorChatMessage key={message.id} message={message} selectedImage={selectedMedia}
     onPickImage={locked?undefined:id=>setSelectedMedia(value=>value===id?undefined:id)}
     onCopy={()=>void navigator.clipboard.writeText(message.text).catch(error=>setNotice(errorText(error)))}
     onEdit={message.role==='user'&&!locked?()=>editMessage({op:'edit',message}):undefined}
     onRetry={message.role==='assistant'&&retry&&!locked&&!working&&media?.status!=='interrupted'&&!message.imagePlacement?
      ()=>editMessage({op:'regenerate',message:retry}):undefined}>
     {media&&<div className="director-chat-media">
      <small role="status">{media.stage}</small>
      {media.error&&<p className="director-chat-error">{media.error}</p>}
      {working&&<button type="button" disabled={pending} onClick={()=>void imageCommand(message.id,'cancel')}>取消出图</button>}
      {media.status==='interrupted'&&<button type="button" disabled={pending} onClick={()=>void imageCommand(message.id,'reconcile')}>核对原出图</button>}
      {media.assetId&&<><button type="button" className="director-media-preview" aria-label="放大聊天成图"
       onClick={event=>openImage?.({id:media.assetId!,alt:'聊天成图',opener:event.currentTarget})}>
       <AssetImage id={media.assetId} alt="聊天成图"/>
      </button>
      <div className="director-chat-message-actions">
       <button type="button" aria-pressed={selectedMedia===media.assetId} onClick={()=>setSelectedMedia(
        value=>value===media.assetId?undefined:media.assetId)}>{selectedMedia===media.assetId?'本轮已点选':'选用这张'}</button>
       <button type="button" onClick={()=>void downloadAsset(media.assetId!,'导演对话图片.'+
        (media.mime==='image/jpeg'?'jpg':media.mime==='image/webp'?'webp':'png')).catch(error=>setNotice(errorText(error)))}>下载原图</button>
      </div></>}
     </div>}
     {message.imagePlacement&&<button type="button" className="director-send" disabled={pending}
      onClick={()=>void imageCommand(message.id,'replace')}>确认替换参考图</button>}
    </DirectorChatMessage>;
   })}
   {active&&<article className="director-chat-message" data-role="assistant"><small>导演</small>
    <p className="director-chat-text">{active.text||(active.stopping?'正在停止…':'正在等待模型回复…')}</p>
    {active.tools&&<DirectorToolLog tools={active.tools}/>}
   </article>}
   {current?.actions?.map(card=>{
    const target={projectId:current.conversation.projectId,conversationId:current.conversation.id,actionId:card.id};
    return <DirectorBusinessCard key={card.id} card={card} disabled={locked}
     onApply={async(selection,maxCost)=>{update(await call({op:'approve-action',...target,selection,maxCost}));}}
     onUndo={async()=>{update(await call({op:'undo-action',...target}));}}
     onTasks={()=>call({op:'list-tasks',...target})}
     onOpenAsset={onOpenAsset} onRelations={onRelations} onReviewAsset={reviewAsset}
     onTaskControl={(taskId,operation)=>call({op:'task-control',...target,taskId,operation})}/>;
   })}
  </div>
  {(notice||workspace.notice)&&<p className="director-chat-notice" role="status">{notice||workspace.notice}</p>}
  <div className="director-chat-compose" onPaste={event=>{
   const files=Array.from(event.clipboardData.items).flatMap(item=>{
    const file=item.kind==='file'&&item.type.startsWith('image/')?item.getAsFile():null;
    return file?[file]:[];
   });
   if(files.length){event.preventDefault();void attach(files);}
  }}>
   {referenceQuery!==undefined&&<aside className="director-chat-picker" aria-label="引用对象">
    <div><input aria-label="搜索引用" placeholder="搜索图片、人物、配置或配方" value={referenceQuery} maxLength={120}
     onChange={event=>setReferenceQuery(event.target.value)}/><button type="button" onClick={()=>setReferenceQuery(undefined)}>关闭</button></div>
    <p>当前工作台 {currentContext.length} 项</p>
    <ul>{matches.map((item,index)=><li key={key(item)}>
     <button type="button" disabled={locked||refs.length>=12} aria-current={index===referenceFocus}
      onClick={()=>pickReference(item,false)} title={item.description+' · '+item.revision}>@ {item.name}</button>
     {item.canAttach&&<button type="button" disabled={locked||uploading||images.length>=directorChatImageLimit} onClick={()=>pickReference(item,true)}>附图</button>}
    </li>)}</ul>
   </aside>}
   {selectedMedia&&<div className="director-chat-badge"><span>已点选聊天图片</span>
    <button type="button" onClick={()=>setSelectedMedia(undefined)}>取消点选</button></div>}
   {edit&&<div className="director-chat-badge"><span>{edit.op==='edit'?'编辑后创建分支':'重新生成将保留原回复'}</span>
    <button type="button" onClick={clearComposer}>取消</button></div>}
   {refs.length>0&&<div className="director-chat-tags">{refs.map(item=><span key={key(item)}>
    @{item.name}<button type="button" disabled={locked} aria-label={'移除引用 '+item.name} onClick={()=>setRefs(refs.filter(ref=>key(ref)!==key(item)))}>×</button>
   </span>)}</div>}
   {images.length>0&&<><div className="director-chat-thumbs">{images.map(item=><div key={key(item)}>
    <AssetImage id={item.id} alt={item.name}/><button type="button" disabled={locked||uploading} aria-label={'移除附件 '+item.name}
     onClick={()=>{setImages(images.filter(photo=>photo.id!==item.id));setConsent(false);}}>×</button>
   </div>)}</div>
    {localImagePlacement?<small>图片将直接放入工作台</small>:
     <label className="director-chat-check"><input type="checkbox" disabled={locked} checked={consent} onChange={event=>setConsent(event.target.checked)}/>
      同意本轮发送 {images.length} 张图片给模型</label>}</>}
   <textarea ref={composer} aria-label="创作消息" placeholder="输入消息，或粘贴、拖入图片" rows={2} maxLength={12000}
    value={text} readOnly={edit?.op==='regenerate'} onChange={event=>{
     const value=event.target.value;setText(value);
     const suffix=/@([^@\n]{0,80})$/.exec(value);
     setReferenceQuery(suffix?suffix[1]:undefined);
    }} onKeyDown={event=>{
     if(event.nativeEvent.isComposing||event.nativeEvent.keyCode===229)return;
     if(event.key==='Escape'){setReferenceQuery(undefined);return;}
     if(referenceQuery!==undefined&&matches.length&&['ArrowDown','ArrowUp'].includes(event.key)){
      event.preventDefault();setReferenceFocus(index=>(index+matches.length+(event.key==='ArrowDown'?1:-1))%matches.length);
      return;
     }
     if(event.key==='Enter'&&!event.shiftKey){
      event.preventDefault();
      if(!locked&&referenceQuery!==undefined&&matches[referenceFocus])pickReference(matches[referenceFocus],false);
      else void send();
     }
    }}/>
   <div className="director-chat-toolbar">
    <input type="file" ref={input} accept="image/png,image/jpeg,image/webp" multiple hidden onChange={event=>{
     void attach(Array.from(event.target.files??[]));event.target.value='';
    }}/>
    <button type="button" disabled={locked||uploading||images.length>=directorChatImageLimit} onClick={()=>input.current?.click()}>{uploading?'导入中…':'添加图片'}</button>
    <button type="button" disabled={locked} onClick={()=>setReferenceQuery(referenceQuery===undefined?'':undefined)}>@ 引用</button>
    {active?<button type="button" className="director-send" disabled={active.stopping} onClick={()=>void stop()}>停止生成</button>:
     <button type="button" className="director-send" onClick={()=>void send()} disabled={blocked||uploading||!text.trim()&&!images.length||needsImageConsent}>
      {pending?'提交中…':edit?.op==='regenerate'?'重新生成':edit?'发送编辑':'发送'}</button>}
   </div>
   {lastBudget?<small title={lastBudget.omittedMessages?'已按预算省略 '+lastBudget.omittedMessages+' 条较早消息':undefined}>
    约 {lastBudget.estimatedInput.toLocaleString()} / {lastBudget.limit.toLocaleString()} 输入 Token
    {lastBudget.omittedMessages?' · 省略 '+lastBudget.omittedMessages+' 条旧消息':''}</small>:
    <small>Codex · {settings?.model??'默认模型'}{settings?.includeWorkbench===false?'':' · 工作台感知'}</small>}
  </div>
 </section>;
}
