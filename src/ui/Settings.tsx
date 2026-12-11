import {EvolinkSettings} from './EvolinkSettings';
import {useEffect,useId,useRef,useState} from 'react';
import type {AppState,CheckResult,QuickSettings} from '../shared/types';
import {renderTemplate} from '../shared/domain';
import {Field,Icon} from './common';
import {dateLabel,downloadBlob,exportZip,extensionVersion,rpc,stageBackup} from './api';
import {CountSelect,RatioSelect,VariableFields,templateVariables,variableDefaults} from './Controls';
import {WebChannelCheck} from './WebChannelCheck';
import {PaletteSettings} from './VisualAnalysis';
import {PreparationSettings} from './PreparationSettings';
import {PreparationControls} from './PreparationControls';
import {normalizeOutputs,generationInputMasks} from '../shared/preparation';

type Props={state:AppState;notify:(text:string,error?:boolean)=>void;onRefresh:(syncDraft?:boolean)=>Promise<void>;
 quickOnly?:boolean};
const settingsGroups=[
 {id:'connections',label:'连接与通道'},
 {id:'defaults',label:'快捷默认'},
 {id:'preparation',label:'参考加工'},
 {id:'backup',label:'资料与备份'},
 {id:'maintenance',label:'站点与维护'},
] as const;
function CheckRow({name,check,detail}:{name:string;check?:CheckResult;detail?:string}){const passed=check?.status==='passed',failed=check?.status==='failed';return <div className="connection-check"><div><strong>{name}</strong><small>{detail||check?.error||(check?.at?`最近检查 ${dateLabel(check.at)}`:'尚无实际验证记录')}</small></div><span className={`check-badge ${passed?'passed':failed?'failed':'untested'}`}><span/>{passed?'通过':failed?'失败':'未测试'}</span></div>;}
export function Settings({state,notify,onRefresh,quickOnly}:Props){
 const normalizedQuick=(saved:QuickSettings):QuickSettings=>({...saved,variables:variableDefaults(state.templates.find(t=>t.id===saved.reverseTemplateId&&t.kind==='reverse'&&!t.deletedAt),saved.variables)});
 const [quick,setQuick]=useState<QuickSettings>(()=>normalizedQuick(state.prefs.quick));const [busy,setBusy]=useState('');const [diagnostics,setDiagnostics]=useState<unknown>();const [stage,setStage]=useState<Awaited<ReturnType<typeof stageBackup>>>();const [backupName,setBackupName]=useState('');const [policy,setPolicy]=useState<'keep'|'copy'>('keep');const [restorePreferences,setRestorePreferences]=useState(false);const [restoreLookDraft,setRestoreLookDraft]=useState(false);const [backupNotice,setBackupNotice]=useState<{message:string;error:boolean}>();const fileInput=useRef<HTMLInputElement>(null);const token=useRef<string|undefined>(undefined);const mounted=useRef(true);
 const backupRestoreHint=useId();
 const indexId=useId();
 const blockedRestoreReason=stage?.counts.lookDraftRestoreBlockedReason;
 const restoringLook=restoreLookDraft&&!blockedRestoreReason;
 const quickDirty=useRef(false);const importing=useRef(false);
 const [projectUrl,setProjectUrl]=useState(state.prefs.chatgptProjectUrl??'');const [conversationUrl,setConversationUrl]=useState(state.prefs.chatgptConversationUrl??'');const projectDirty=useRef(false);
 useEffect(()=>{if(!projectDirty.current){setProjectUrl(state.prefs.chatgptProjectUrl??'');setConversationUrl(state.prefs.chatgptConversationUrl??'');}},[state.prefs.chatgptProjectUrl,state.prefs.chatgptConversationUrl]);
 useEffect(()=>{if(!quickDirty.current)setQuick(normalizedQuick(state.prefs.quick));},[state.prefs.quick,state.templates]);
 useEffect(()=>()=>{mounted.current=false;const held=token.current;if(held&&!importing.current){token.current=undefined;void rpc('backup.release',{token:held}).catch(()=>{});}},[]);
 async function perform(name:string,fn:()=>Promise<unknown>,message?:string){if(name==='import'&&importing.current)return;setBusy(name);if(name==='import')importing.current=true;try{await fn();if(name==='quick')quickDirty.current=false;if(message)notify(message);}catch(e){const message=(e as Error).message;if(name==='import'&&mounted.current)setBackupNotice({message,error:true});else notify(message,true);}finally{if(name==='import'){importing.current=false;if(!mounted.current&&token.current){const held=token.current;token.current=undefined;void rpc('backup.release',{token:held}).catch(()=>{});}}if(mounted.current)setBusy('');}}
 async function release(){const held=token.current;if(held){await rpc('backup.release',{token:held});token.current=undefined;}setStage(undefined);setBackupName('');setRestoreLookDraft(false);setBackupNotice(undefined);}
 const patch=(p:Partial<QuickSettings>)=>{quickDirty.current=true;setQuick(q=>({...q,...p}));};
 const quickTemplate=state.templates.find(t=>t.id===quick.reverseTemplateId&&t.kind==='reverse'&&!t.deletedAt);
 const chooseReverse=(id:string)=>patch({reverseTemplateId:id,variables:variableDefaults(state.templates.find(t=>t.id===id&&t.kind==='reverse'&&!t.deletedAt))});
 async function saveQuick(){if(normalizeOutputs(quick.outputs).includes('reverse')&&!quickTemplate)throw new Error('请选择有效的默认反推方案');const next={characterId:quick.characterId,reverseTemplateId:quick.reverseTemplateId,mode:quick.mode,ratio:quick.ratio,count:quick.count,batch:quick.batch,variables:variableDefaults(quickTemplate,quick.variables),outputs:normalizeOutputs(quick.outputs),inputs:{...generationInputMasks(quick.inputs,quick.mode),source:quick.mode==='reference'}};if(quickTemplate&&next.outputs.includes('reverse'))renderTemplate(quickTemplate,next.variables);await rpc('prefs.save',{prefs:{quick:next}});setQuick(q=>({...q,...next}));}
 const quickDefaults=<section className="settings-section"><div className="section-heading"><div><span className="eyebrow">网页悬浮入口</span><h3>一键创作的默认设置</h3></div></div><PreparationControls value={normalizeOutputs(quick.outputs)} disabled={!!busy} onChange={outputs=>patch({outputs})}/><p className="muted">悬浮窗勾选「推／拆／模」后，点「确认输出」只制作参考，点「一键生成」自动接续成片。当前网页已打开的工作台设置优先。</p><div className="form-grid"><Field label="默认人物卡"><select value={quick.characterId} onChange={e=>patch({characterId:e.target.value})}><option value="">未选择人物</option>{state.cards.filter(c=>!c.deletedAt).map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></Field><Field label="默认反推方案"><select value={quick.reverseTemplateId} onChange={e=>chooseReverse(e.target.value)}>{state.templates.filter(t=>t.kind==='reverse'&&!t.deletedAt).map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</select></Field><Field label="默认生图模式"><select value={quick.mode} onChange={e=>patch({mode:e.target.value as QuickSettings['mode']})}><option value="prompt">不传样片原图</option><option value="reference">传入样片原图</option></select></Field><Field label="多图方式"><select value={quick.batch} onChange={e=>patch({batch:e.target.value as QuickSettings['batch']})}><option value="variants">多个版本</option><option value="series">拍一套</option></select></Field><Field label="默认画幅"><RatioSelect value={quick.ratio} onChange={ratio=>patch({ratio})}/></Field><Field label="默认张数"><CountSelect value={quick.count} onChange={count=>patch({count})}/></Field></div>{templateVariables(quickTemplate).length>0&&<><h4>反推变量默认值</h4><VariableFields template={quickTemplate} values={quick.variables} onChange={variables=>patch({variables})}/></>}<button className="primary small" disabled={!!busy} onClick={()=>void perform('quick',saveQuick,'快捷默认设置已保存')}><Icon name="check" size={15}/>保存快捷默认</button></section>;
 if(quickOnly)return quickDefaults;
 const connection=state.connection;
 const projectSettings=<section className="settings-section">
  <div className="section-heading"><div><span className="eyebrow">ChatGPT 网页</span><h3>生成对话</h3></div></div>
  <p className="muted">填写固定对话后，任务只在该对话内排队、复用。留空则使用多个专用对话并行生成，空闲后复用。</p>
  <Field label="ChatGPT 项目首页" hint="粘贴以 /project 结尾的项目首页网址；留空可使用普通 ChatGPT 对话。"><input type="url" aria-label="ChatGPT 项目首页" value={projectUrl} disabled={!!busy} placeholder="https://chatgpt.com/g/g-p-…/project" onChange={e=>{projectDirty.current=true;setProjectUrl(e.target.value);}}/></Field>
  <Field label="固定复用对话（选填）" hint="粘贴已建好的对话完整网址（含 /c/…），例如项目里的“并行1”。固定对话繁忙时会等待，不新建对话。新任务开始前会清空专用对话中未发送的文字和附件。"><input type="url" aria-label="固定复用对话" value={conversationUrl} disabled={!!busy} placeholder="https://chatgpt.com/g/g-p-…/c/…" onChange={e=>{projectDirty.current=true;setConversationUrl(e.target.value);}}/></Field>
  <div className="actions"><button className="primary small" aria-label="保存生成对话" disabled={!!busy} onClick={()=>void perform('project',async()=>{const saved=await rpc<AppState['prefs']>('prefs.save',{prefs:{chatgptProjectUrl:projectUrl.trim(),chatgptConversationUrl:conversationUrl.trim()}});projectDirty.current=false;setProjectUrl(saved.chatgptProjectUrl??'');setConversationUrl(saved.chatgptConversationUrl??'');},'生成对话已保存，将用于新任务')}>保存生成对话</button>{state.prefs.chatgptConversationUrl?<a className="button small" href={state.prefs.chatgptConversationUrl} target="_blank" rel="noreferrer">打开固定对话</a>:state.prefs.chatgptProjectUrl&&<a className="button small" href={state.prefs.chatgptProjectUrl} target="_blank" rel="noreferrer">打开当前项目</a>}</div>
  <p className="settings-footnote">已经开始的任务仍在原对话完成或核对。请保持 Chrome 和任务网页打开，无需停留在该标签页。</p>
 </section>;
 return <div className="settings-layout settings-indexed">
  <nav className="settings-index" aria-label="设置分类">
   {settingsGroups.map(group=><a key={group.id} href={'#'+indexId+'-'+group.id} onClick={event=>{
    const section=event.currentTarget.ownerDocument.getElementById(indexId+'-'+group.id);
    if(!section)return;
    event.preventDefault();
    section.scrollIntoView({block:'start',inline:'nearest'});
    section.focus({preventScroll:true});
   }}>{group.label}</a>)}
  </nav>
  <div className="settings-groups">
  <section className="settings-group" id={indexId+'-connections'} tabIndex={-1} aria-label="连接与通道">
<section className="settings-section"><div className="section-heading"><div><span className="eyebrow">本机 Codex</span><h3>连接与能力</h3></div><button className="button small" disabled={!!busy} onClick={()=>void perform('status',async()=>{await rpc('status');await onRefresh();},'连接状态已刷新；能力记录来自实际任务')}><Icon name="refresh" size={15}/>{busy==='status'?'检查中…':'重新检查连接'}</button></div><div className="checks"><CheckRow name="本机连接器" check={connection.connected?{status:'passed',at:0}:connection.error?{status:'failed',at:0}:undefined} detail={connection.connected?`已连接${connection.version?` · v${connection.version}`:''}`:connection.error||'连接器未就绪'}/><CheckRow name="Codex 登录" check={typeof connection.loggedIn==='boolean'?{status:connection.loggedIn?'passed':'failed',at:0}:undefined} detail={connection.loggedIn?`使用本机登录${connection.codexVersion?` · ${connection.codexVersion}`:''}`:connection.loggedIn===false?'请在官方 Codex 完成登录后重新检查':'等待连接器返回登录状态'}/><CheckRow name="图片反推实测" check={connection.checks?.reverse}/><CheckRow name="图片生成实测" check={connection.checks?.generate}/><CheckRow name="参考生图实测" check={connection.checks?.reference}/></div><p className="settings-footnote">资料保存在本机。发起创作时，选中的图片和提示词会发送到所选生成通道；无需填写 API Key。</p></section>
 <EvolinkSettings prefs={state.prefs} notify={notify}/>
 {projectSettings}
 <section className="settings-section"><WebChannelCheck state={state} disabled={!!busy||projectDirty.current} notify={notify} onRefresh={onRefresh}/></section>
  </section>
  <section className="settings-group" id={indexId+'-defaults'} tabIndex={-1} aria-label="快捷默认">
  {quickDefaults}
  </section>
  <section className="settings-group" id={indexId+'-preparation'} tabIndex={-1} aria-label="参考加工">
 <PaletteSettings prefs={state.prefs} notify={notify}/>
 <PreparationSettings prefs={state.prefs} notify={notify}/>
  </section>
  <section className="settings-group" id={indexId+'-backup'} tabIndex={-1} aria-label="资料与备份">
 <section className="settings-section">
  <div className="section-heading"><div><span className="eyebrow">给灵感一份备份</span><h3>完整资料备份</h3></div><Icon name="download" size={24}/></div>
  <p className="muted">包含图片、人物卡、方案、任务与创作记录。已有的人像风格草稿和操作回执也会存入完整 ZIP。</p>
  <div className="actions">
   <button className="button" disabled={!!busy} onClick={()=>void perform('textExport',async()=>{
    const recipes=await rpc('template.exportText');
    downloadBlob(new Blob([JSON.stringify(recipes,null,2)],{type:'application/json'}),
     `映作文字配方_${new Date().toLocaleDateString('sv-SE')}.json`);
   },'文字配方已交给浏览器下载')}><Icon name="download"/>{busy==='textExport'?'正在导出…':'导出文字配方'}</button>
   <button className="button" disabled={!!busy} onClick={()=>void perform('export',()=>exportZip({type:'all'},`映作完整备份_${new Date().toLocaleDateString('sv-SE')}.zip`),'备份已交给浏览器下载')}><Icon name="download"/>{busy==='export'?'正在打包…':'导出完整 ZIP'}</button>
   <button className="button" disabled={!!busy} onClick={()=>fileInput.current?.click()}><Icon name="upload"/>{busy==='stage'?'正在检查…':'选择备份导入'}</button>
   <input ref={fileInput} hidden type="file" accept="application/zip,.zip" onChange={e=>{
    const file=e.target.files?.[0];e.target.value='';
    if(file)void perform('stage',async()=>{
     await release();const result=await stageBackup(file);
     if(!mounted.current){await rpc('backup.release',{token:result.token});return;}
     token.current=result.token;setStage(result);setBackupName(file.name);
    });
   }}/>
  </div>
  {stage&&<div className="backup-preview">
   <strong><Icon name="check" size={16}/>{backupName}</strong>
   <div className="backup-counts"><span><b>{stage.counts.assets}</b>图片</span><span><b>{stage.counts.cards}</b>人物卡</span><span><b>{stage.counts.templates}</b>方案</span><span><b>{stage.counts.jobs}</b>任务</span></div>
   <Field label="遇到相同资料 ID 时"><select value={policy} onChange={e=>setPolicy(e.target.value as 'keep'|'copy')}><option value="keep">保留本机已有资料，合并新资料</option><option value="copy">把冲突资料另存一份</option></select></Field>
   {stage.counts.hasLookDraft&&<>
    <label className="check"><input type="checkbox" checked={restoringLook} disabled={!!blockedRestoreReason||!!busy} aria-describedby={backupRestoreHint} onChange={e=>setRestoreLookDraft(e.target.checked)}/>恢复人像风格草稿及回执</label>
    <p id={backupRestoreHint} className={blockedRestoreReason?'draft-sync-notice':'muted'}>{blockedRestoreReason??'备份包含人像风格草稿及回执。恢复需使用空工作台，并一并使用备份中的偏好设置。'}</p>
   </>}
   <label className="check"><input type="checkbox" checked={restoringLook||restorePreferences} disabled={restoringLook} onChange={e=>setRestorePreferences(e.target.checked)}/>同时恢复备份中的偏好设置</label>
   <div className="actions">
    <button className="primary small" disabled={!!busy} onClick={()=>void perform('import',async()=>{
     setBackupNotice(undefined);
     const restore=stage.counts.hasLookDraft===true&&restoringLook;
     const counts=await rpc<Record<string,number>>('backup.import',{token:stage.token,policy,restorePreferences, ...(restore?{restoreLookDraft:true}:{})});
     token.current=undefined;setStage(undefined);setBackupName('');setRestoreLookDraft(false);
     quickDirty.current=false;
     await onRefresh(counts.lookDraft===1);
     const status=counts.lookDraft===1?'人像风格草稿及回执已恢复':restore?'未恢复人像风格草稿及回执':'';
     const message=[`导入完成 · ${counts.assets??0} 张图片、${counts.cards??0} 张人物卡、${counts.templates??0} 个方案`,status].filter(Boolean).join('。');
     const error=restore&&counts.lookDraft!==1;
     if(mounted.current)setBackupNotice({message,error});else notify(message,error);
    })}>{busy==='import'?'正在导入…':'确认导入'}</button>
    <button className="button small" disabled={!!busy} onClick={()=>void perform('release',release)}>取消</button>
   </div>
  </div>}
  {backupNotice&&<p role={backupNotice.error?'alert':'status'} className={backupNotice.error?'draft-sync-notice':'muted'}>{backupNotice.message}</p>}
 </section>
  </section>
  <section className="settings-group" id={indexId+'-maintenance'} tabIndex={-1} aria-label="站点与维护">
 <section className="settings-section"><div className="section-heading"><div><span className="eyebrow">网页图片入口</span><h3>已关闭的站点</h3></div></div>{state.prefs.disabledSites.length?<div className="site-list">{state.prefs.disabledSites.map(site=><div key={site}><span>{site}</span><button className="text-button" disabled={!!busy} onClick={()=>void perform('site',()=>rpc('prefs.save',{prefs:{disabledSites:state.prefs.disabledSites.filter(s=>s!==site)}}),'已恢复该站点图片入口')}>恢复显示</button></div>)}</div>:<p className="muted">没有关闭的站点。可在网页图片入口点击 × 关闭当前站点。</p>}</section>
 <section className="settings-section maintenance-section"><div className="section-heading"><div><span className="eyebrow">可见、可检查</span><h3>本机维护</h3></div><label className="switch"><input type="checkbox" aria-label="开启本机维护模式" checked={state.prefs.maintenance} disabled={!!busy} onChange={e=>{const enabled=e.target.checked;void perform('maintenance',async()=>{await rpc('prefs.save',{prefs:{maintenance:enabled}});if(!enabled)setDiagnostics(undefined);},enabled?'已启用本机维护模式':'已关闭本机维护模式');}}/><span/></label></div><p className="muted">查看连接与运行状态，导出脱敏诊断，供后续维护排查。</p>{state.prefs.maintenance&&<><div className="actions"><button className="button small" disabled={!!busy} onClick={()=>void perform('diagnostics',async()=>setDiagnostics(await rpc('diagnostics')))}>{busy==='diagnostics'?'读取中…':'读取脱敏诊断'}</button>{diagnostics!==undefined&&<button className="button small" onClick={()=>downloadBlob(new Blob([JSON.stringify(diagnostics,null,2)],{type:'application/json'}),'映作脱敏诊断.json')}><Icon name="download" size={15}/>下载 JSON</button>}</div>{diagnostics!==undefined&&<pre className="diagnostics">{JSON.stringify(diagnostics,null,2)}</pre>}</>}</section><div className="settings-version"><span className="brand-word">映作</span> 人物卡创作工作台 <span>v{extensionVersion()}</span></div>
  </section>
  </div>
 </div>;
}
