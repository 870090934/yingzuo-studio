import {useState} from 'react';
import {ART_STYLE_ID} from '../../shared/art-style/catalog';
import {parameterGroups} from '../../shared/parameter-catalog';
import {describeProfessionalField,listArtSchemeDefinitions,listProfessionalDirectory,professionalSections as sections} from '../../shared/professional-directory';

const directory=listProfessionalDirectory();
const artSchemes=listArtSchemeDefinitions();

export function ExperienceLibraries({onOpen,onPortraitLook,onTemplates,onReturn,unavailableReason}:{
  onOpen:(id:string)=>void;
  onPortraitLook:()=>void;
  onTemplates:()=>void;
  onReturn:()=>void;
  unavailableReason?:string;
}) {
  const [category,setCategory]=useState<string>('');
  const [search,setSearch]=useState('');
  const [selectedId,setSelectedId]=useState<string>();
  const query=search.trim().toLocaleLowerCase();
  const matches=(text:string)=>text.toLocaleLowerCase().includes(query);
  const matchingArt=artSchemes.filter(scheme=>[scheme.name,scheme.presetId,...scheme.fields.flatMap(f=>[f.name,f.fieldId])].some(matches));
  const visible=directory.filter(row=>{
    if(category&&row.category!==category)return false;
    if(!query||row.id===ART_STYLE_ID&&matchingArt.length)return true;
    const library=row.library;
    return [row.name,row.id,row.category,...(library?.presets.flatMap(preset=>[preset.name,preset.id])??[]),
      ...(library?.variables.flatMap(variable=>[variable.name,variable.id])??[])].some(text=>text.toLocaleLowerCase().includes(query));
  });
  const selected=visible.find(row=>row.id===selectedId)??visible[0];
  const library=selected?.library;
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
          onClick={()=>setSelectedId(row.id)}><strong>{row.name}</strong><span>{row.category}</span></button>)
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
        <button type="button" disabled={!!unavailableReason} onClick={()=>{
          if(selected.id==='portrait-look')onPortraitLook();
          else onOpen(selected.id);
        }}>{selected.id==='portrait-look'?'打开人像风格目录':'打开原配置器'}</button>
      </section>}
    </div>
  </div>;
}
