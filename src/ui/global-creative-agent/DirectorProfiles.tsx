import {useEffect,useState} from 'react';
import {directorBase,directorFacets,directorKey,validateDirectorProfile,type DirectorCatalog,type DirectorProfile,type DirectorVersion} from '../../shared/director-profiles';
import {directorReasoningModels,unboundDirectorModels,type DirectorModels} from '../../shared/director-models';
import {EVOLINK_MODELS} from '../../shared/evolink';
import {rpc} from '../api';

const builtin:DirectorProfile={name:directorBase.name,brief:directorBase.systemPrompt,facets:[]};
export function DirectorProfiles({changed,fullPage=false}:{changed?:()=>void;fullPage?:boolean}){
  const [catalog,setCatalog]=useState<DirectorCatalog>(),[selected,setSelected]=useState(directorBase.id);
  const [form,setForm]=useState<DirectorProfile>(builtin),[archive,setArchive]=useState('');
  const [notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false);
  const [modelDraft,setModelDraft]=useState<DirectorModels>(unboundDirectorModels);
  const [creating,setCreating]=useState(false);
  const bindingKey=selected===directorBase.id?directorBase.id+'@'+directorBase.version:selected;
  const attached=catalog?.modelsByVersion?.[bindingKey]??unboundDirectorModels();
  const selectedIsActive=!creating&&catalog?.active===selected;
  const selectedVersion=catalog?.versions.find(v=>directorKey(v)===selected);
  const selectedRoleId=selectedVersion?.id??directorBase.id;
  const roleVersions=new Map<string,DirectorVersion[]>();
  for(const version of catalog?.versions??[]){
    const versions=roleVersions.get(version.id)??[];
    versions.push(version);
    roleVersions.set(version.id,versions);
  }
  const currentVersions=roleVersions.get(selectedRoleId)??[];
  const activeName=catalog?.active===directorBase.id?directorBase.name:catalog?.versions.find(v=>directorKey(v)===catalog.active)?.name;
  function select(key:string,c:DirectorCatalog){
    const item=c.versions.find(v=>directorKey(v)===key);
    setCreating(false);setNotice('');
    setSelected(key);setForm(item?{name:item.name,brief:item.brief,facets:item.facets}:builtin);
    const versionKey=key===directorBase.id?directorBase.id+'@'+directorBase.version:key;
    setModelDraft(c.modelsByVersion?.[versionKey]??unboundDirectorModels());
  }
  async function load(){
    setLoading(true);setNotice('');
    try{const c=await rpc<DirectorCatalog>('agent.roles.list');setCatalog(c);select(c.active??directorBase.id,c);}
    catch(e){setNotice((e as Error).message);}
    finally{setLoading(false);}
  }
  useEffect(()=>{if(fullPage)void load();},[fullPage]);
  async function save(action:'activate'|'derive'|'revise',key:string|null,profile?:DirectorProfile){
    if(!catalog||busy)return;
    setBusy(true);setNotice('');
    try{const c=await rpc<DirectorCatalog>('agent.roles.change',{command:{action,key,profile,expectedRevision:catalog.revision}});
      setCatalog(c);select(action==='activate'?key??directorBase.id:directorKey(c.versions[c.versions.length-1]),c);
      changed?.();setNotice(action==='activate'?'启用状态已保存':action==='revise'?'已保存新版本':'已创建岗位');
    }catch(e){setNotice((e as Error).message);}finally{setBusy(false);}
  }
  async function bindModel(lane:keyof DirectorModels){
    if(!catalog||busy||!selectedIsActive)return;
    setBusy(true);setNotice('');
    try{
      const result=await rpc<DirectorCatalog>('agent.roles.change',{command:{action:'bindModel',key:bindingKey,lane,
        model:modelDraft[lane],expectedRevision:catalog.revision}});
      setCatalog(result);
      changed?.();setNotice('岗位模型已保存');
    }catch(error){setNotice((error as Error).message);}finally{setBusy(false);}
  }
  const content=<>
    {loading&&<p role="status">正在读取本机岗位…</p>}
    {catalog&&<fieldset disabled={busy||loading}><legend>{creating?'新建岗位':'本机岗位版本'}</legend>
      {!creating&&<label>岗位版本<select value={selected} onChange={e=>select(e.target.value,catalog)}>
        {(!fullPage||selectedRoleId===directorBase.id)&&<option value={directorBase.id}>{directorBase.name} · {directorBase.version}</option>}
        {(fullPage?currentVersions:catalog.versions).map(v=><option value={directorKey(v)} key={directorKey(v)}>{v.name} · v{v.version}</option>)}</select></label>}
      {(!fullPage||!creating)&&<p role="status">{activeName?'当前启用 · '+activeName:'本地导演已停用'}</p>}
      <label>岗位名称<input maxLength={64} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
      <label>本地工作简报<textarea maxLength={4000} value={form.brief} onChange={e=>setForm({...form,brief:e.target.value})}/></label>
      <details><summary>选用专业分面</summary><div className="yz-director-facets">{directorFacets.map(f=><label key={f.id}><input type="checkbox" checked={form.facets.includes(f.id)}
        onChange={e=>setForm({...form,facets:e.target.checked?[...form.facets,f.id]:form.facets.filter(id=>id!==f.id)})}/>{f.id}</label>)}</div></details>
      <div className="yz-director-role-actions">
        {creating?<>
          <button type="button" disabled={!form.name.trim()||!form.brief.trim()} onClick={()=>void save('derive',directorBase.id,form)}>保存岗位</button>
          <button type="button" onClick={()=>select(selected,catalog)}>取消新建</button>
        </>:<>
          <button type="button" onClick={()=>void save('derive',selected,form)}>创建衍生岗位</button>
          {selectedVersion&&<button type="button" disabled={currentVersions.some(v=>v.version>selectedVersion.version)} onClick={()=>void save('revise',selected,form)}>保存新版本</button>}
          <button type="button" disabled={selectedIsActive} onClick={()=>void save('activate',selected)}>启用所选版本</button>
          <button type="button" disabled={!catalog.active} onClick={()=>void save('activate',null)}>停用本地导演</button>
        </>}
      </div>
      <details><summary>导入或导出岗位配置</summary>
        <label>岗位 JSON<textarea value={archive} maxLength={24000} onChange={e=>setArchive(e.target.value)}/></label>
        <div className="yz-director-role-actions">
          {!creating&&<button type="button" onClick={()=>{const item=selectedVersion??builtin;
            setArchive(JSON.stringify({schema:1,profile:{name:item.name,brief:item.brief,facets:item.facets}},null,2));}}>导出所选版本</button>}
          <button type="button" onClick={()=>{try{const data=JSON.parse(archive);if(data.schema!==1||Object.keys(data).some(k=>k!=='profile'&&k!=='schema'))throw Error('岗位格式无效');
            setForm(validateDirectorProfile(data.profile));setNotice(creating?'已读入表单，请核对后保存岗位':'已读入表单，请核对后创建衍生岗位');}catch(e){setNotice((e as Error).message);}}}>载入表单</button>
        </div></details>
      {!fullPage&&<button type="button" onClick={()=>void load()}>重读岗位目录</button>}</fieldset>}
    {fullPage&&catalog&&!creating&&<fieldset disabled={busy||loading}><legend>岗位模型</legend>
      {!selectedIsActive&&<p>启用所选岗位版本后即可修改模型绑定。</p>}
      <div className="yz-director-model">
        <label>推理模型<select disabled={!selectedIsActive} value={modelDraft.reasoning??''}
          onChange={event=>setModelDraft({...modelDraft,reasoning:(event.target.value||null) as DirectorModels['reasoning']})}>
          <option value="">未绑定</option>{directorReasoningModels.map(model=><option key={model} value={model}>{model} · Codex</option>)}
        </select></label>
        <button type="button" disabled={!selectedIsActive||modelDraft.reasoning===attached.reasoning}
          onClick={()=>void bindModel('reasoning')}>保存推理模型</button>
      </div>
      <div className="yz-director-model">
        <label>执行模型<select disabled={!selectedIsActive} value={modelDraft.execution??''}
          onChange={event=>setModelDraft({...modelDraft,execution:(event.target.value||null) as DirectorModels['execution']})}>
          <option value="">未绑定</option>{EVOLINK_MODELS.map(model=><option key={model.id} value={model.id}>{model.label} · EvoLink API</option>)}
        </select></label>
        <button type="button" disabled={!selectedIsActive||modelDraft.execution===attached.execution}
          onClick={()=>void bindModel('execution')}>保存执行模型</button>
      </div>
    </fieldset>}
    {notice&&<p role="status">{notice}</p>}
    {!catalog&&!loading&&notice&&<button type="button" onClick={()=>void load()}>重新读取岗位目录</button>}
  </>;
  if(!fullPage)return <details onToggle={e=>{if(e.currentTarget.open&&!catalog&&!loading)void load();}}><summary>管理导演岗位</summary>{content}</details>;
  if(!catalog)return content;
  return <div className="yz-director-manager">
    <fieldset className="yz-director-roles" disabled={busy||loading}><legend>Agent 岗位</legend>
      <div className="yz-director-role-actions">
        <button type="button" aria-pressed={creating} onClick={()=>{setCreating(true);setForm({name:'',brief:'',facets:[]});setNotice('');}}>＋ 新建岗位</button>
        <button type="button" onClick={()=>void load()}>重读目录</button>
      </div>
      <div className="yz-director-role-options">
        <button type="button" aria-pressed={!creating&&selectedRoleId===directorBase.id} onClick={()=>select(directorBase.id,catalog)}>
          <span>{directorBase.name}</span><small>{catalog.active===directorBase.id?'已启用':'内置'}</small>
        </button>
        {[...roleVersions].map(([id,versions])=>{
          const latest=versions.reduce((newest,version)=>version.version>newest.version?version:newest);
          const active=versions.find(version=>directorKey(version)===catalog.active);
          return <button type="button" key={id} aria-pressed={!creating&&selectedRoleId===id} onClick={()=>select(directorKey(active??latest),catalog)}>
            <span>{(active??latest).name}</span><small>{active?'已启用':`${versions.length} 个版本`}</small>
          </button>;
        })}
      </div>
    </fieldset>
    <div className="yz-director-role-editor">{content}</div>
  </div>;
}
