import {useEffect,useState} from 'react';
import {ART_STYLE_ID} from '../../shared/art-style/catalog';
import {parameterGroups} from '../../shared/parameter-catalog';
import {describeProfessionalField,listArtSchemeDefinitions,listProfessionalDirectory,professionalSections as sections} from '../../shared/professional-directory';
import {professionalNavigationOperation,type ProfessionalLibraryDirectoryEntry,type ProfessionalNavigationTarget} from '../../shared/professional-navigation';
import {rpc} from '../api';

const directory=listProfessionalDirectory();
const artSchemes=listArtSchemeDefinitions();

export function ExperienceLibraries({onOpen,onPortraitLook,onTemplates,onReturn,onTrial,unavailableReason}:{
  onOpen:(id:string)=>void;
  onPortraitLook:()=>void;
  onTemplates:()=>void;
  onReturn:()=>void;
  onTrial?:(target:ProfessionalNavigationTarget,origin:HTMLElement)=>void;
  unavailableReason?:string;
}) {
  const [category,setCategory]=useState<string>('');
  const [search,setSearch]=useState('');
  const [selectedId,setSelectedId]=useState<string>();
  const [focus,setFocus]=useState<{owner:string;value:string}>();
  const [catalogue,setCatalogue]=useState<ProfessionalLibraryDirectoryEntry[]>([]);
  const [readIssue,setReadIssue]=useState('');
  useEffect(()=>{
    if(!onTrial)return;
    let active=true;
    void rpc<ProfessionalLibraryDirectoryEntry[]>(professionalNavigationOperation,{request:{op:'list'}})
      .then(data=>{if(active)setCatalogue(data);})
      .catch(error=>{if(active)setReadIssue(error.message);});
    return ()=>{active=false;};
  },[!!onTrial]);
  const query=search.trim().toLocaleLowerCase();
  const matches=(text:string)=>text.toLocaleLowerCase().includes(query);
  const matchingArt=artSchemes.filter(scheme=>[scheme.name,scheme.presetId,...scheme.fields.flatMap(f=>[f.name,f.fieldId])].some(matches));
  const visible=directory.filter(row=>{
    if(category&&row.category!==category)return false;
    if(!query||row.id===ART_STYLE_ID&&matchingArt.length)return true;
    const library=row.library;
    const current=catalogue.find(entry=>entry.library.owner===row.id);
    return [row.name,row.id,row.category,...(library?.presets.flatMap(preset=>[preset.name,preset.id])??[]),
      ...(library?.variables.flatMap(variable=>[variable.name,variable.id])??[]),
      ...(current?.presets.flatMap(preset=>[preset.name,preset.id])??[]),
      ...(current?.fields.flatMap(field=>[field.name,field.id])??[])].some(text=>text.toLocaleLowerCase().includes(query));
  });
  const selected=visible.find(row=>row.id===selectedId)??visible[0];
  const library=selected?.library;
  const exact=catalogue.find(row=>row.library.owner===selected?.id);
  const focusId=focus&&focus.owner===exact?.library.owner?focus.value:'';
  const needsExactFocus=focusId!==''&&!(exact?.fields.some(field=>!field.layer&&'field:'+field.id===focusId)||
    exact?.presets.some(preset=>'preset:'+preset.id===focusId));
  const target=exact?{kind:'library' as const,library:exact.library,
    ...(focusId.startsWith('field:')&&exact.fields.some(field=>!field.layer&&field.id===focusId.slice(6))?{fieldId:focusId.slice(6)}:{}),
    ...(focusId.startsWith('preset:')&&exact.presets.some(preset=>preset.id===focusId.slice(7))?{presetId:focusId.slice(7)}:{})}:undefined;
  return <div className="yz-x-library">
    <div className="yz-x-library-tools">
      <button type="button" onClick={onReturn}>返回工作台</button>
      <button type="button" onClick={onTemplates} disabled={!!unavailableReason}>打开方案库</button>
      <label>搜索专业库 <input type="search" placeholder="名称、预设或参数" value={search} onChange={event=>setSearch(event.target.value)}/></label>
      {unavailableReason&&<p role="status">{unavailableReason}</p>}
    </div>
    <div className="yz-x-library-grid">
      <nav className="yz-x-library-categories" aria-label="专业库分类">
        <button type="button" aria-pressed={!category} onClick={()=>setCategory('')}>全部</button>
        {sections.map(section=><button key={section.name} type="button" aria-pressed={category===section.name}
          onClick={()=>setCategory(section.name)}>{section.name}</button>)}
      </nav>
      <section className="yz-x-library-directory" aria-label="专业库目录">
        {visible.length?visible.map(row=><button key={row.id} type="button" aria-pressed={selected?.id===row.id}
          onClick={()=>{setSelectedId(row.id);setFocus(undefined);}}><strong>{row.name}</strong><span>{row.category}</span></button>)
          :<p role="status">没有符合条件的专业库。</p>}
      </section>
      {selected&&<section className="yz-x-inspector" aria-label="专业库详情">
        <h2>{selected.name}</h2>
        {library&&<>
          <p>内置库版本 {library.version} · {library.presets.length} 个预设</p>
          {library.parameter_guide&&<details><summary>参数与限制</summary><p>{library.parameter_guide}</p></details>}
          <details><summary>参数分组</summary><ul>{parameterGroups(library).flatMap(({variable,auxiliary})=>[variable,...auxiliary]).map(variable=>{
            const field=describeProfessionalField(library,variable.id)!;
            return <li key={field.fieldId}>{field.name} · {field.fieldId}
              {field.number&&<> · {field.number.min} 至 {field.number.max}{field.number.unit}，步长 {field.number.step}</>}
              {field.layerAnchor&&<> · {library.repeat!.label}内参数</>}
            </li>;
          })}</ul></details>
          {!!library.presets.length&&<details><summary>内置预设</summary><ul>
            {library.presets.filter(preset=>!query||preset.name.toLocaleLowerCase().includes(query)||preset.id.toLocaleLowerCase().includes(query))
              .map(preset=><li key={preset.id}>{preset.name}</li>)}
          </ul></details>}
        </>}
        {selected.id===ART_STYLE_ID&&<details open><summary>原生技法方案</summary><ul>
          {(matchingArt.length?matchingArt:artSchemes).map(scheme=><li key={scheme.presetId}><strong>{scheme.name}</strong> · {scheme.observation}</li>)}
        </ul></details>}
        {selected.id==='portrait-look'&&<p>在现有风格目录查看示意、适用条件与可采用参数。</p>}
        {onTrial&&exact&&target&&<>
          <label>返回工作台时定位 <select value={focusId} onChange={event=>setFocus({owner:exact.library.owner,value:event.target.value})}>
            <option value="">当前参数库</option>
            <optgroup label="专业字段">{exact.fields.filter(field=>!field.layer).map(field=><option key={field.id} value={'field:'+field.id}>{field.name}</option>)}</optgroup>
            <optgroup label="具体预设">{exact.presets.map(preset=><option key={preset.id} value={'preset:'+preset.id}>{preset.name}</option>)}</optgroup>
          </select></label>
          <button type="button" disabled={!!unavailableReason||needsExactFocus} onClick={event=>onTrial(target,event.currentTarget)}>返回工作台预览试拍</button>
        </>}
        {readIssue&&onTrial&&<p role="status">{readIssue}</p>}
        <button type="button" disabled={!!unavailableReason} onClick={()=>{
          if(selected.id==='portrait-look')onPortraitLook();
          else onOpen(selected.id);
        }}>{selected.id==='portrait-look'?'打开人像风格目录':'打开原配置器'}</button>
      </section>}
    </div>
  </div>;
}
