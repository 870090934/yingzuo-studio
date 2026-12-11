import {useEffect,useRef,useState} from 'react';
import {directorImportLimit,mergeDirectorImport,readDirectorImport} from '../../shared/director-import';
import {directorConfigOperation,directorMemoryKinds,readDirectorConfig,readDirectorModulePack,type DirectorConfig,
 type DirectorConfigView,type DirectorMemory,type DirectorModule} from '../../shared/director-config';
import {directorChatBudgets,directorChatEfforts,type DirectorChatSettings,type DirectorChatReference} from '../../shared/director-chat';
import {directorReasoningModels} from '../../shared/director-models';
import {validateDirectorProfile} from '../../shared/director-profiles';
import type {DirectorWorkspaceView} from '../../shared/director-workspace';
import {downloadBlob,rpc} from '../api';
import {DirectorProfiles} from './DirectorProfiles';

const tabs=['基础配置','专业知识与技能','工具与权限','创作记忆'] as const;
const memoryLabels=['审美偏好','创作习惯','人物要求','视觉效果','满意作品','反馈与修改','方案与提示词'];
type Tool={id:string;description:string;level:number};
const call=<T,>(request:Record<string,unknown>)=>rpc<T>(directorConfigOperation,{request});
const exportJson=(value:unknown,name:string)=>downloadBlob(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}),name+'.json');

export function DirectorConfiguration(){
 const importInput=useRef<HTMLInputElement>(null);
 const [view,setView]=useState<DirectorConfigView>(),[draft,setDraft]=useState<DirectorConfig>();
 const [tab,setTab]=useState<typeof tabs[number]>(tabs[0]),[tools,setTools]=useState<Tool[]>([]);
 const [moduleId,setModuleId]=useState(''),[memoryId,setMemoryId]=useState(''),[query,setQuery]=useState('');
 const [archive,setArchive]=useState(''),[revision,setRevision]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [moduleHistory,setModuleHistory]=useState<{id:string;versions:{version:number}[]}>(),[moduleVersion,setModuleVersion]=useState('');
 const [projects,setProjects]=useState<DirectorWorkspaceView['projects']>([]);
 const [referenceQuery,setReferenceQuery]=useState(''),[references,setReferences]=useState<DirectorChatReference[]>([]);
 const accept=(next:DirectorConfigView)=>{setView(next);setDraft(next.config);};
 async function run(action:()=>Promise<void>){
  setBusy(true);setNotice('');
  try{await action();}catch(error){setNotice((error as Error).message);}finally{setBusy(false);}
 }
 useEffect(()=>{void run(async()=>{
  const [config,registered,workspace]=await Promise.all([call<DirectorConfigView>({op:'read'}),call<Tool[]>({op:'tools'}),
   rpc<DirectorWorkspaceView>('director.workspace',{request:{op:'list',projectId:null}})]);
  accept(config);setTools(registered);setProjects(workspace.projects);
 });},[]);
 if(!draft||!view)return <p role="status">{notice||'正在读取导演配置…'}</p>;
 const settings=draft.settings,editSettings=(patch:Partial<DirectorChatSettings>)=>setDraft({...draft,settings:{...settings,...patch}});
 const module=draft.modules.find(row=>row.id===moduleId),memory=draft.memories.find(row=>row.id===memoryId);
 const updateModule=(patch:Partial<DirectorModule>)=>setDraft({...draft,modules:draft.modules.map(row=>row.id===moduleId?{...row,...patch}:row)});
 const updateMemory=(patch:Partial<DirectorMemory>)=>setDraft({...draft,memories:draft.memories.map(row=>row.id===memoryId?{...row,...patch}:row)});
 const dirty=JSON.stringify(view.config)!==JSON.stringify(draft);
 async function save(){
  const next=await call<DirectorConfigView>({op:'save',expectedRevision:view!.revision,config:draft});
  accept(next);setNotice('导演配置已保存 · v'+next.revision);
 }
 function importFull(){
  if(!archive.trim())throw Error('请先选择配置文件，或粘贴完整的配置 JSON');
  const value=JSON.parse(archive);
  if(value?.schema===1&&value.profile&&Object.keys(value).every(key=>key==='profile'||key==='schema')){
   const profile=validateDirectorProfile(value.profile);
   setDraft({...draft!,name:profile.name,settings:{...settings,systemPrompt:profile.brief}});
   setNotice('旧岗位简报已载入系统提示词，核对后保存。旧分面仍保存在原岗位记录中。');
   return;
  }
  setDraft(readDirectorConfig(value));setNotice('配置已载入编辑区，核对后保存新版本。');
 }
 return <section className="yz-director-config" aria-label="导演配置">
  <nav className="yz-director-role-actions" aria-label="导演配置栏目">
   {tabs.map(item=><button type="button" key={item} aria-pressed={tab===item} onClick={()=>{setTab(item);setQuery('');}}>{item}</button>)}
  </nav>
  <fieldset disabled={busy}>
   <legend>{tab}</legend>
   {tab==='基础配置'&&<>
    <div className="yz-director-role-actions">
     <button type="button" onClick={()=>importInput.current?.click()}>导入配置文件</button>
     <input ref={importInput} aria-label="选择导演配置文件" type="file" accept=".json,application/json" hidden onChange={event=>{
      const file=event.target.files?.[0];event.target.value='';
      if(!file)return;
      void run(async()=>{
       if(file.size>directorImportLimit)throw Error('导演配置文件超过 512 KiB');
       let value:unknown;
       try{value=JSON.parse((await file.text()).replace(/^\uFEFF/,''));}
       catch{throw Error('请选择有效的导演配置 JSON 文件');}
       setDraft(mergeDirectorImport(draft,readDirectorImport(value)));
       setNotice('已载入配置文件，原有模型、权限、记忆和专业模块已保留，可以核对后保存。');
      });
     }}/>
    </div>
    <label>导演名称<input maxLength={80} value={draft.name} onChange={event=>setDraft({...draft,name:event.target.value})}/></label>
    <label>系统提示词<textarea maxLength={12000} value={settings.systemPrompt??''} onChange={event=>editSettings({systemPrompt:event.target.value})}/></label>
    <p>系统提示词用于下一轮模型请求。留空时使用通用创作助手提示词。</p>
    <div className="yz-director-config-grid">
     <label>对话模型<select value={settings.model??''} onChange={event=>editSettings({model:(event.target.value||null) as DirectorChatSettings['model']})}>
      <option value="">未绑定</option>{directorReasoningModels.map(model=><option value={model} key={model}>{model} · Codex</option>)}
     </select></label>
     <label>推理强度<select value={settings.effort} onChange={event=>editSettings({effort:event.target.value as DirectorChatSettings['effort']})}>
      {directorChatEfforts.map(effort=><option key={effort}>{effort}</option>)}</select></label>
     <label>对话上下文预算<select value={settings.budget} onChange={event=>editSettings({budget:Number(event.target.value) as DirectorChatSettings['budget']})}>
      {directorChatBudgets.map(budget=><option key={budget}>{budget}</option>)}</select></label>
    </div>
    <label>回复偏好<textarea maxLength={4000} value={settings.instructions} onChange={event=>editSettings({instructions:event.target.value})}/></label>
    <details><summary>配置导入导出与历史版本</summary>
     <label>配置 JSON<textarea value={archive} onChange={event=>setArchive(event.target.value)}/></label>
     <div className="yz-director-role-actions">
      <button type="button" onClick={()=>void run(async()=>importFull())}>载入导演配置</button>
      <button type="button" onClick={()=>exportJson(view.config,'映作导演配置')}>导出已保存配置</button>
     </div>
     <label>历史版本<select value={revision} onChange={event=>setRevision(event.target.value)}>
      <option value="">选择历史版本</option>{view.versions.map(item=><option key={item.revision} value={item.revision}>v{item.revision} · {new Date(item.time).toLocaleString('zh-CN')}</option>)}
     </select></label>
     <button type="button" disabled={!revision||dirty} onClick={()=>void run(async()=>{
      accept(await call<DirectorConfigView>({op:'restore',expectedRevision:view.revision,revision:Number(revision)}));setNotice('历史配置已恢复为新版本');
     })}>恢复所选版本</button>
    </details>
   </>}
   {tab==='专业知识与技能'&&<>
    <div className="yz-director-role-actions">
     <button type="button" onClick={()=>{const id=crypto.randomUUID();setModuleId(id);setDraft({...draft,modules:[...draft.modules,
      {id,version:1,kind:'knowledge',scope:'custom',title:'',tags:[],enabled:true,body:''}]});}}>新建专业模块</button>
     <button type="button" disabled={!module||dirty} onClick={()=>exportJson({format:'yingzuo.director.modules',schema:1,modules:[module]},'映作专业模块')}>导出所选模块</button>
    </div>
    <label>检索知识与技能<input value={query} onChange={event=>setQuery(event.target.value)}/></label>
    <label>专业模块<select value={moduleId} onChange={event=>setModuleId(event.target.value)}><option value="">选择模块</option>
     {draft.modules.filter(row=>[row.id,row.title,...row.tags].join(' ').toLowerCase().includes(query.toLowerCase())||row===module)
      .map(row=><option key={row.id} value={row.id}>{row.title||'未命名'} · v{row.version} · {row.enabled?'启用':'停用'}</option>)}</select></label>
    {module&&<>
     <label>模块名称<input maxLength={100} value={module.title} onChange={event=>updateModule({title:event.target.value})}/></label>
     <div className="yz-director-config-grid">
      <label>类型<select value={module.kind} onChange={event=>updateModule({kind:event.target.value as DirectorModule['kind']})}>
       <option value="knowledge">知识</option><option value="skill">技能</option></select></label>
      <label>范围<select value={module.scope} onChange={event=>updateModule({scope:event.target.value as DirectorModule['scope']})}>
       <option value="public">公共</option><option value="specialized">专项</option><option value="custom">自定义</option></select></label>
      <label className="yz-director-checkbox"><input type="checkbox" checked={module.enabled} onChange={event=>updateModule({enabled:event.target.checked})}/>启用模块</label>
     </div>
     <label>标签（空格分隔）<input key={module.id} defaultValue={module.tags.join(' ')} onBlur={event=>updateModule({tags:event.target.value.split(/\s+/).filter(Boolean)})}/></label>
     <label>模块正文<textarea maxLength={24000} value={module.body} onChange={event=>updateModule({body:event.target.value})}/></label>
     <div className="yz-director-role-actions">
      <button type="button" disabled={dirty} onClick={()=>void run(async()=>{
       const versions=await call<{version:number}[]>({op:'module-versions',id:module.id});
       setModuleHistory({id:module.id,versions});setModuleVersion('');
      })}>读取模块历史</button>
      {moduleHistory?.id===module.id&&<>
       <label>模块版本<select value={moduleVersion} onChange={event=>setModuleVersion(event.target.value)}>
        <option value="">选择历史版本</option>{moduleHistory.versions.map(row=><option key={row.version} value={row.version}>v{row.version}</option>)}
       </select></label>
       <button type="button" disabled={dirty||!moduleVersion} onClick={()=>void run(async()=>{
        accept(await call<DirectorConfigView>({op:'restore-module',expectedRevision:view.revision,id:module.id,version:Number(moduleVersion)}));
        setModuleHistory(undefined);setNotice('已恢复此模块的历史内容');
       })}>恢复模块版本</button>
      </>}
     </div>
    </>}
    <details><summary>导入独立模块包</summary>
     <label>模块包 JSON<textarea value={archive} onChange={event=>setArchive(event.target.value)}/></label>
     <button type="button" onClick={()=>void run(async()=>{
      const modules=readDirectorModulePack(JSON.parse(archive));
      if(modules.some(item=>draft.modules.some(row=>row.id===item.id)))throw Error('模块编号已存在，请修改导入编号');
      setDraft({...draft,modules:[...draft.modules,...modules]});setNotice('模块已载入，请检查后保存');
     })}>载入模块包</button>
    </details>
   </>}
   {tab==='工具与权限'&&<>
    <label className="yz-director-checkbox"><input type="checkbox" checked={settings.includeWorkbench} onChange={event=>editSettings({includeWorkbench:event.target.checked})}/>自动感知工作台</label>
    <label className="yz-director-checkbox"><input type="checkbox" checked={settings.autoImages!==false} onChange={event=>editSettings({autoImages:event.target.checked})}/>按需发送已授权的工作台图片</label>
    <label className="yz-director-checkbox"><input type="checkbox" checked={settings.autoSavePlans===true} onChange={event=>editSettings({autoSavePlans:event.target.checked})}/>预授权保存规划草稿</label>
    <label>每张执行单的任务上限<input type="number" min={1} max={99} value={draft.maxTaskImages} onChange={event=>setDraft({...draft,maxTaskImages:Number(event.target.value)})}/></label>
    <p>业务修改与图像执行单按差异和预算逐次确认。此处的开关控制导演可用工具。</p>
    <details><summary>工具清单 · {tools.length}</summary>
     {tools.map(tool=><label className="yz-director-checkbox" key={tool.id}><input type="checkbox" checked={!draft.deniedTools.includes(tool.id)}
      onChange={event=>setDraft({...draft,deniedTools:event.target.checked?draft.deniedTools.filter(id=>id!==tool.id):[...draft.deniedTools,tool.id]})}/>
      <span>L{tool.level} · {tool.description} <small>({tool.id})</small></span></label>)}
    </details>
   </>}
   {tab==='创作记忆'&&<>
    <button type="button" onClick={()=>{const id=crypto.randomUUID();setMemoryId(id);setDraft({...draft,memories:[...draft.memories,
     {id,kind:'aesthetic',projectId:null,title:'',body:''}]});}}>添加已确认记忆</button>
    <label>检索创作记忆<input value={query} onChange={event=>setQuery(event.target.value)}/></label>
    <label>选择记忆<select value={memoryId} onChange={event=>setMemoryId(event.target.value)}><option value="">选择记忆</option>
     {draft.memories.filter(row=>[row.title,row.body].join(' ').toLowerCase().includes(query.toLowerCase())||row===memory)
      .map(row=><option key={row.id} value={row.id}>{row.title||'未命名'}</option>)}</select></label>
    {memory&&<>
     <label>类型<select value={memory.kind} onChange={event=>updateMemory({kind:event.target.value as DirectorMemory['kind']})}>
      {directorMemoryKinds.map((kind,index)=><option key={kind} value={kind}>{memoryLabels[index]}</option>)}</select></label>
     <label>名称<input value={memory.title} maxLength={100} onChange={event=>updateMemory({title:event.target.value})}/></label>
     <label>记忆正文<textarea value={memory.body} maxLength={6000} onChange={event=>updateMemory({body:event.target.value})}/></label>
     <label>作用范围<select value={memory.projectId??''} onChange={event=>updateMemory({projectId:event.target.value||null})}>
      <option value="">长期通用</option>{projects.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
     </select></label>
     <details><summary>关联作品、人物卡或配方</summary>
      {memory.reference&&<p>{memory.reference.kind} · {memory.reference.id} · {memory.reference.revision}</p>}
      <label>对象名称<input value={referenceQuery} maxLength={120} onChange={event=>setReferenceQuery(event.target.value)}/></label>
      <button type="button" disabled={!referenceQuery.trim()} onClick={()=>void run(async()=>{
       const result=await rpc<{matches:DirectorChatReference[]}>('director.chat',{request:{op:'context',query:referenceQuery.trim()}});
       setReferences(result.matches.filter(row=>['asset','card','template'].includes(row.kind)).slice(0,15));
      })}>查找关联对象</button>
      <label>采用对象<select value="" onChange={event=>{
       if(!event.target.value)return;
       const source=references[Number(event.target.value)];
       if(source)updateMemory({reference:{id:source.id,kind:source.kind,revision:source.revision}});
      }}><option value="">选择关联结果</option>{references.map((source,index)=><option key={source.kind+source.id} value={index}>{source.name}</option>)}</select></label>
      {memory.reference&&<button type="button" onClick={()=>updateMemory({reference:undefined})}>清除关联</button>}
     </details>
     <button type="button" onClick={()=>{setDraft({...draft,memories:draft.memories.filter(row=>row.id!==memoryId)});setMemoryId('');}}>从当前配置移除</button>
    </>}
   </>}
  </fieldset>
  <div className="yz-director-role-actions">
   <button type="button" disabled={busy||!dirty} onClick={()=>void run(save)}>保存导演配置</button>
   <button type="button" disabled={busy||!dirty} onClick={()=>{setDraft(view.config);setNotice('');}}>撤回未保存更改</button>
  </div>
  {notice&&<p role="status">{notice}</p>}
  <details><summary>历史岗位配置</summary><DirectorProfiles fullPage/></details>
 </section>;
}
