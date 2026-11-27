import {useState} from 'react';
import {directorBase,directorFacets,directorKey,validateDirectorProfile,type DirectorCatalog,type DirectorProfile} from '../../shared/director-profiles';
import {rpc} from '../api';

const builtin:DirectorProfile={name:directorBase.name,brief:directorBase.systemPrompt,facets:[]};
export function DirectorProfiles({changed}:{changed:()=>void}){
  const [catalog,setCatalog]=useState<DirectorCatalog>(),[selected,setSelected]=useState(directorBase.id);
  const [form,setForm]=useState<DirectorProfile>(builtin),[archive,setArchive]=useState('');
  const [notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  function select(key:string,c:DirectorCatalog){
    const item=c.versions.find(v=>directorKey(v)===key);
    setSelected(key);setForm(item?{name:item.name,brief:item.brief,facets:item.facets}:builtin);
  }
  async function load(){
    try{const c=await rpc<DirectorCatalog>('agent.roles.list');setCatalog(c);select(c.active??directorBase.id,c);}
    catch(e){setNotice((e as Error).message);}
  }
  async function save(action:'activate'|'derive'|'revise',key:string|null,profile?:DirectorProfile){
    if(!catalog||busy)return;
    setBusy(true);setNotice('');
    try{const c=await rpc<DirectorCatalog>('agent.roles.change',{command:{action,key,profile,expectedRevision:catalog.revision}});
      setCatalog(c);select(action==='activate'?key??directorBase.id:directorKey(c.versions[c.versions.length-1]),c);
      changed();setNotice(action==='activate'?'启用状态已保存':'已保存为独立版本，可选中并启用');
    }catch(e){setNotice((e as Error).message);}finally{setBusy(false);}
  }
  return <details onToggle={e=>{if(e.currentTarget.open&&!catalog)void load();}}><summary>管理导演岗位</summary>
    {catalog&&<fieldset disabled={busy}><legend>本机岗位版本</legend>
      <label>岗位版本<select value={selected} onChange={e=>select(e.target.value,catalog)}>
        <option value={directorBase.id}>{directorBase.name} · {directorBase.version}</option>
        {catalog.versions.map(v=><option value={directorKey(v)} key={directorKey(v)}>{v.name} · v{v.version}</option>)}</select></label>
      <p role="status">{catalog.active?'当前启用 · '+(catalog.active===directorBase.id?directorBase.name:catalog.versions.find(v=>directorKey(v)===catalog.active)?.name):'本地导演已停用'}</p>
      <label>岗位名称<input maxLength={64} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
      <label>本地工作简报<textarea maxLength={4000} value={form.brief} onChange={e=>setForm({...form,brief:e.target.value})}/></label>
      <details><summary>选用专业分面</summary>{directorFacets.map(f=><label key={f.id}><input type="checkbox" checked={form.facets.includes(f.id)}
        onChange={e=>setForm({...form,facets:e.target.checked?[...form.facets,f.id]:form.facets.filter(id=>id!==f.id)})}/>{f.id}</label>)}</details>
      <button type="button" onClick={()=>void save('derive',selected,form)}>创建衍生岗位</button>
      {selected!==directorBase.id&&<button type="button" onClick={()=>void save('revise',selected,form)}>保存新版本</button>}
      <button type="button" disabled={catalog.active===selected} onClick={()=>void save('activate',selected)}>启用所选版本</button>
      <button type="button" disabled={!catalog.active} onClick={()=>void save('activate',null)}>停用本地导演</button>
      <details><summary>导入或导出岗位配置</summary>
        <label>岗位 JSON<textarea value={archive} maxLength={24000} onChange={e=>setArchive(e.target.value)}/></label>
        <button type="button" onClick={()=>{const item=catalog.versions.find(v=>directorKey(v)===selected)??builtin;
          setArchive(JSON.stringify({schema:1,profile:{name:item.name,brief:item.brief,facets:item.facets}},null,2));}}>导出所选版本</button>
        <button type="button" onClick={()=>{try{const data=JSON.parse(archive);if(data.schema!==1||Object.keys(data).some(k=>k!=='profile'&&k!=='schema'))throw Error('岗位格式无效');
          setForm(validateDirectorProfile(data.profile));setNotice('已读入表单，请核对后创建衍生岗位');}catch(e){setNotice((e as Error).message);}}}>载入表单</button></details>
      <button type="button" onClick={()=>void load()}>重读岗位目录</button></fieldset>}
    {notice&&<p role="status">{notice}</p>}</details>;
}
