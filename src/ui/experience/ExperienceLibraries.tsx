import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {ART_STYLE_ID,ART_STYLE_VERSION,artModes,artVariables} from '../../shared/art-style/catalog';
import {original,type Fields,type Library,type Preset} from '../../shared/configurator';
import {parameterGroups} from '../../shared/parameter-catalog';
import {helpLabels,optionHelp,presetHelp,variableHelp,type HelpKey,type HelpText} from '../../shared/parameter-help';
import {describeProfessionalField,listArtSchemeDefinitions,listProfessionalDirectory,professionalSections as sections} from '../../shared/professional-directory';
import {professionalNavigationOperation,type ProfessionalLibraryDirectoryEntry,type ProfessionalLibraryIdentity,type ProfessionalNavigationTarget} from '../../shared/professional-navigation';
import type {Ref} from '../../shared/portrait-look';
import type {Template} from '../../shared/types';
import type {RecipeIdentity} from '../RecipeInspection';
import {rpc} from '../api';
import {catalogAvailability,catalogCategory,filterCatalog,isReferenceLook} from '../portrait-look/catalog-display';
import {portraitLookReads,sameRef,subscribeToPortraitLookChanges,validateDirectory,type Directory} from '../portrait-look/read-only';

const directory=listProfessionalDirectory();
const artSchemes=listArtSchemeDefinitions();
const lookId='portrait-look';

type LibraryTarget=Extract<ProfessionalNavigationTarget,{kind:'library'}>;
export type ProfessionalDirectoryLocation=LibraryTarget
  | {kind:'art-style';libraryVersion:string;presetId:string}
  | {kind:'portrait-look';look:Ref};
type DefinitionReply={identity:ProfessionalLibraryIdentity;definition:Library};
type Readback<T>={key:string;data?:T;error?:string};
const libraryKey=({owner,libraryVersion,ownerRevision}:ProfessionalLibraryIdentity)=>
  JSON.stringify([owner,libraryVersion,ownerRevision]);
const readError=(error:unknown,fallback:string)=>error instanceof Error?error.message:fallback;

const useNotes:Record<string,string>={
  camera_variation:'画幅和镜头设置按当前创作范围确认。打开字段或预设只定位。',
  lighting:'全局光比与单个灯层独立。灯层字段须在原配置器中选定灯层实例。',
  photographic_color:'选择摄影色彩和采用色板是不同操作。色板按来源和版本核验。',
  image_quality:'按父项和原库取值组织画质。模型与通道参数在执行预检中确认。',
  pose_expression:'先核对当前人物及支撑、接触对象。与场景的绑定在原配置器确认。',
  face_morphology:'按人物身份和局部作用区域核对应用。身份保护可阻止面部改写。',
  female_body:'应用体型或保形约束前核对当前人物和实际作用范围。',
  skin_surface:'全局肤质和材质层独立。区域与覆涂在指定材质层确认。',
  makeup_styling:'妆容和发型按各自部位确认，采用受人物保护及作用区约束。',
  wardrobe_styling:'服装与配饰按现有角色设定及参考资料确认，保护已指定细节。',
  scene_styling:'场景物件、姿态支撑和特效引用须以当前场景实例为准。',
  visual_effects:'在原配置器确认实际对象、局部范围与保护。仅列出当前库的效果选项。',
};

function Knowledge({item,keys}:{item:HelpText;keys:readonly HelpKey[]}){
  const entries=keys.filter(key=>item[key]?.trim());
  return entries.length?<dl className="yz-professional-knowledge">{entries.map(key=><div key={key}>
    <dt>{helpLabels[key]}</dt><dd>{item[key]}</dd>
  </div>)}</dl>:null;
}

function Guide({value}:{value:string}){
  return <div>{value.split(/\r?\n/).map((line,index)=>{
    if(line.startsWith('# '))return <h3 key={index}>{line.slice(2)}</h3>;
    if(line.startsWith('## '))return <h4 key={index}>{line.slice(3)}</h4>;
    if(!line.trim())return null;
    return <p key={index}>{line.replace(/^- /,'• ').split(/\*\*(.+?)\*\*/g).map((part,j)=>
      j%2?<strong key={j}>{part}</strong>:part)}</p>;
  })}</div>;
}

function PresetValues({library,preset,expanded}:{library:Library;preset:Preset;expanded:boolean}){
  function values(fields:Fields){
    return library.variables.flatMap(field=>{
      const labels=(fields.selections[field.id]??[]).map(id=>id===original?'保持原图':
        field.options.find(option=>option.id===id)?.name??id);
      const custom=fields.custom_values[field.id];
      if(custom)labels.push(custom+(field.number?.unit??''));
      return labels.length?[<div key={field.id}><dt>{field.name} · {field.id}</dt><dd>{labels.join('、')}</dd></div>]:[];
    });
  }
  return <details open={expanded||undefined}><summary>预设登记值</summary><dl className="yz-professional-knowledge">{values(preset)}</dl>
    {preset.layers?.map((layer,index)=><div key={layer.instanceId??index}>
      <h4>{library.repeat?.label??'图层'} {index+1}{layer.enabled===false?' · 已停用':''}</h4>
      <dl className="yz-professional-knowledge">{values(layer)}</dl>
    </div>)}
  </details>;
}

export function LibraryKnowledge({library,focusId,expanded=false}:{library:Library;focusId:string;expanded?:boolean}){
  const selectedField=focusId.startsWith('field:')?library.variables.find(row=>row.id===focusId.slice(6)):undefined;
  const preset=focusId.startsWith('preset:')?library.presets.find(row=>row.id===focusId.slice(7)):undefined;
  const groups=parameterGroups(library);
  const groupedIds=new Set(groups.flatMap(({variable,auxiliary})=>[variable.id,...auxiliary.map(field=>field.id)]));
  const fields=[...groups.flatMap(({variable,auxiliary})=>[variable,...auxiliary]),
    ...library.variables.filter(field=>!groupedIds.has(field.id))];
  return <>
    {library.parameter_guide&&<details open={expanded||undefined}><summary>参数与限制</summary><Guide value={library.parameter_guide}/></details>}
    {selectedField&&<div className="yz-professional-selection">
      <h3>{selectedField.name} · {selectedField.id}</h3>
      <p>{[selectedField.text_only?'文本':selectedField.selection_type==='multi'?'多选':'单选',
        selectedField.required?'必填':'可选',selectedField.allow_custom?'允许自定义':null].filter(Boolean).join(' · ')}</p>
      <Knowledge item={selectedField} keys={variableHelp}/>
      {selectedField.parent_variable&&<p>由 {library.variables.find(row=>row.id===selectedField.parent_variable)?.name??selectedField.parent_variable}
        {selectedField.active_options?.length?'（'+selectedField.active_options.join('、')+'）':''}控制可见性。</p>}
      {!!selectedField.options.length&&<details open key={selectedField.id}><summary>登记选项（{selectedField.options.length}）</summary>
        <ul>{selectedField.options.map(option=><li key={option.id}>
          {option.name} · {option.id}<Knowledge item={option} keys={optionHelp}/>
        </li>)}</ul></details>}
    </div>}
    {preset&&<div className="yz-professional-selection"><h3>{preset.name} · {preset.id}</h3>
      <Knowledge item={preset} keys={presetHelp}/>
      <PresetValues library={library} preset={preset} expanded={expanded}/>
      <p>{preset.custom?'本机自定义预设':'内置预设'}。预设需在原配置器中明确选择并确认。</p>
    </div>}
    <details open={expanded||undefined}><summary>参数分组（{library.variables.length}）</summary><ul>{fields.map(variable=>{
      const field=describeProfessionalField(library,variable.id)!;
      return <li key={field.fieldId}>{field.name} · {field.fieldId}
        {field.number&&<> · {field.number.min} 至 {field.number.max}{field.number.unit}，步长 {field.number.step}</>}
        {field.layerAnchor&&<> · 按{library.repeat!.label}实例定位</>}
        {expanded&&!selectedField&&<Knowledge item={variable} keys={variableHelp}/>}
      </li>;
    })}</ul></details>
    {!!library.presets.length&&<details><summary>登记预设（{library.presets.length}）</summary><ul>
      {library.presets.map(row=><li key={row.id}>{row.name} · {row.id}</li>)}
    </ul></details>}
  </>;
}

type Recipe = Pick<Template,'id'|'kind'|'name'|'version'|'description'|'category'|'deletedAt'|'photography'>;
const noRecipes:readonly Recipe[]=[];
const sameRecipe=(a:RecipeIdentity,b:RecipeIdentity)=>a.id===b.id&&a.kind===b.kind&&a.version===b.version;

export function professionalTrialFocusKey(target:ProfessionalNavigationTarget):string {
  if(target.kind==='template')return JSON.stringify(['professional-trial','template',target.templateKind,target.id,target.version]);
  const {owner,libraryVersion,ownerRevision}=target.library;
  return JSON.stringify(['professional-trial','library',owner,libraryVersion,ownerRevision,target.fieldId??null,target.presetId??null]);
}

export function ExperienceLibraries({onOpen,onPortraitLook,onTemplates,onReturn,onTrial,onLocate,unavailableReason,
  templates=noRecipes,onInspectTemplate,surface='library',directoryRevision='',active=true}:{
  onOpen:(id:string)=>void;
  onPortraitLook:()=>void;
  onTemplates:()=>void;
  onReturn:()=>void;
  onTrial?:(target:ProfessionalNavigationTarget,origin:HTMLElement)=>void;
  onLocate?:(target:ProfessionalDirectoryLocation)=>void|Promise<void>;
  unavailableReason?:string;
  templates?:readonly Recipe[];
  onInspectTemplate?:(identity:RecipeIdentity)=>void;
  surface?:'library'|'config';
  directoryRevision?:string;
  active?:boolean;
}) {
  const [category,setCategory]=useState<string>('');
  const [searches,setSearches]=useState({directory:'',plans:''});
  const [selectedId,setSelectedId]=useState<string>();
  const [focus,setFocus]=useState<{owner:string;key:string;value:string}>();
  const [artSelection,setArtSelection]=useState('');
  const [lookSelection,setLookSelection]=useState<Ref>();
  const [view,setView]=useState<'directory'|'plans'>('directory');
  const [display,setDisplay]=useState<'grid'|'list'>('grid');
  const [recipe,setRecipe]=useState<RecipeIdentity>();
  const [refresh,setRefresh]=useState(0);
  const [readback,setReadback]=useState<{stamp:string;rows:ProfessionalLibraryDirectoryEntry[];error?:string}>();
  const [definitionRead,setDefinitionRead]=useState<Readback<Library>>();
  const [lookRead,setLookRead]=useState<Readback<Directory>>();
  const [locating,setLocating]=useState(false);
  const [locateIssue,setLocateIssue]=useState('');
  const locateTicket=useRef(0);
  const hasHostDirectory=surface==='config'||!!onTrial||!!onLocate;
  const capability=hasHostDirectory&&active;
  const stamp=JSON.stringify([surface,directoryRevision,refresh]);
  const current=capability&&readback?.stamp===stamp?readback:undefined;
  const catalogue=current?.rows??[];
  const readIssue=current?.error;
  const headingId=useId();
  const plansEnabled=!!onInspectTemplate;
  const showPlans=plansEnabled&&view==='plans';
  const searchKey=showPlans?'plans':'directory',search=searches[searchKey];
  useEffect(()=>{
    if(capability)return subscribeToPortraitLookChanges(()=>setRefresh(value=>value+1));
  },[capability]);
  useEffect(()=>{
    if(!capability){
      // A return may focus a newly mounted button before the fresh directory arrives.
      setReadback(undefined);
      return;
    }
    let live=true;
    void rpc<ProfessionalLibraryDirectoryEntry[]>(professionalNavigationOperation,{request:{op:'list'}})
      .then(rows=>{if(live)setReadback({stamp,rows});})
      .catch(error=>{if(live)setReadback({stamp,rows:[],error:error instanceof Error?error.message:'专业目录无法读取'});});
    return ()=>{live=false;};
  },[capability,stamp]);
  const query=search.trim().toLocaleLowerCase();
  const matches=(text:string)=>text.toLocaleLowerCase().includes(query);
  const matchingArt=artSchemes.filter(scheme=>[scheme.name,scheme.presetId,scheme.observation,
    ...scheme.fields.flatMap(f=>[f.name,f.fieldId,...f.options.flatMap(option=>[option.id,option.name])])].some(matches));
  const visibleArt=['艺术表现',ART_STYLE_ID,'画面与风格'].some(matches)?artSchemes:matchingArt;
  const matchingVocabulary=Object.entries(artVariables).filter(([id,name])=>matches(id)||matches(name));
  const lookCatalogue=lookRead?.key===stamp?lookRead.data:undefined;
  const lookQuery=['人像风格预览',lookId,'画面与风格'].some(matches)?'':query;
  const matchingLooks=filterCatalog(lookCatalogue?.looks??[],{query:lookQuery,category:'',family:''});
  const visible=directory.filter(row=>{
    if(category&&row.category!==category)return false;
    if(!query||row.id===ART_STYLE_ID&&(matchingArt.length||matchingVocabulary.length)||
      row.id===lookId&&matchingLooks.length)return true;
    const library=row.library;
    const current=catalogue.find(entry=>entry.library.owner===row.id);
    return [row.name,current?.name??'',row.id,row.category,...(!current?library?.presets.flatMap(preset=>[preset.name,preset.id])??[]:[]),
      ...(!current?library?.variables.flatMap(variable=>[variable.name,variable.id])??[]:[]),
      ...(current?.presets.flatMap(preset=>[preset.name,preset.id])??[]),
      ...(current?.fields.flatMap(field=>[field.name,field.id])??[])].some(text=>text.toLocaleLowerCase().includes(query));
  });
  const selected=visible.find(row=>row.id===selectedId)??visible[0];
  const exact=catalogue.find(row=>row.library.owner===selected?.id);
  const exactKey=exact?libraryKey(exact.library):undefined;
  const definitionKey=exactKey===undefined?undefined:JSON.stringify([stamp,exactKey]);
  const definition=definitionRead?.key===definitionKey?definitionRead?.data:undefined;
  const definitionIssue=definitionRead?.key===definitionKey?definitionRead?.error:undefined;
  const focusId=focus?.key===exactKey?focus?.value??'':'';
  const field=exact?.fields.find(row=>'field:'+row.id===focusId);
  const preset=exact?.presets.find(row=>'preset:'+row.id===focusId);
  const focusExpired=!!focus&&focus.owner===selected?.id&&focus.key!==exactKey;
  const needsExactFocus=focusExpired||!!focusId&&(!preset&&(!field||field.layer));
  const target:LibraryTarget|undefined=exact&&!needsExactFocus?{kind:'library',library:exact.library,
    ...(field?{fieldId:field.id}:{}),...(preset?{presetId:preset.id}:{})}:undefined;
  const chosenArt=visibleArt.find(row=>row.presetId===artSelection);
  const chosenLook=lookSelection&&matchingLooks.find(look=>sameRef(look,lookSelection));
  const lookExpired=!!lookSelection&&!!lookCatalogue&&!lookCatalogue.looks.some(row=>sameRef(row,lookSelection));
  const readLook=active&&hasHostDirectory&&!showPlans;
  const locateTarget:ProfessionalDirectoryLocation|undefined=selected?.id===ART_STYLE_ID
    ? chosenArt&&{kind:'art-style',libraryVersion:chosenArt.libraryVersion,presetId:chosenArt.presetId}
    : selected?.id===lookId
      ? chosenLook&&{kind:'portrait-look',look:{id:chosenLook.id,revision:chosenLook.revision}}
      : focusId?target:undefined;
  const locateKey=JSON.stringify([locateTarget,stamp,active,showPlans,selected?.id,unavailableReason]);
  useLayoutEffect(()=>{
    setLocating(false);setLocateIssue('');
    return ()=>{locateTicket.current++;};
  },[locateKey]);
  useEffect(()=>{
    if(!definitionKey||!exact||!capability||showPlans)return;
    let live=true;
    void rpc<DefinitionReply>(professionalNavigationOperation,{request:{op:'definition',library:exact.library}})
      .then(({identity,definition})=>{
        if(libraryKey(identity)!==exactKey||definition.library_id!==identity.owner||definition.version!==identity.libraryVersion)
          throw Error('读取的参数定义与所选版本不匹配，请刷新目录。');
        if(live)setDefinitionRead({key:definitionKey,data:definition});
      })
      .catch(error=>{if(live)setDefinitionRead({key:definitionKey,error:readError(error,'当前版本定义暂不可读。')});});
    return ()=>{live=false;};
  },[capability,definitionKey,exact,exactKey,showPlans]);
  useEffect(()=>{
    if(!readLook)return;
    let live=true;
    void portraitLookReads.open().then(value=>validateDirectory(value))
      .then(value=>{if(live&&value.schema===1)setLookRead({key:stamp,data:value});})
      .catch(error=>{if(live)setLookRead({key:stamp,error:readError(error,'人像风格目录暂不可读。')});});
    return ()=>{live=false;};
  },[readLook,stamp]);
  async function locate(location:ProfessionalDirectoryLocation){
    if(!onLocate||!active||showPlans||locating||unavailableReason)return;
    const ticket=++locateTicket.current;
    setLocating(true);setLocateIssue('');
    try {
      if(location.kind==='library'){
        await rpc(professionalNavigationOperation,{request:{op:'check',target:location}});
      }else if(location.kind==='portrait-look'){
        const latest=validateDirectory(await portraitLookReads.open());
        if(!latest.looks.some(row=>sameRef(row,location.look)))throw Error('所选风格版本已更新，请刷新后重新选择。');
      }
      if(ticket===locateTicket.current)await onLocate(location);
    }catch(error){
      if(ticket===locateTicket.current)setLocateIssue(readError(error,'当前选项无法定位。'));
    }finally{
      if(ticket===locateTicket.current)setLocating(false);
    }
  }
  const plans=templates.filter(t=>t.deletedAt===undefined&&(t.kind==='generation'||t.kind==='body')&&
    (surface!=='config'||!!t.photography)&&[t.name,t.id,t.description,t.category].some(matches));
  const chosen=recipe?plans.find(t=>sameRecipe(t,recipe)):undefined;
  const revised=recipe&&!chosen&&templates.some(t=>t.id===recipe.id&&t.kind===recipe.kind&&t.version!==recipe.version);
  const templateTarget=chosen&&{kind:'template' as const,id:chosen.id,version:chosen.version,
    templateKind:chosen.kind as 'generation'|'body'};
  const standalone=surface==='library';
  const resultCount=showPlans?plans.length:visible.length;
  const displayOptions=standalone&&<div className="yz-professional-display" role="group" aria-label="目录显示方式">
    <button type="button" aria-pressed={display==='grid'} onClick={()=>setDisplay('grid')}>网格</button>
    <button type="button" aria-pressed={display==='list'} onClick={()=>setDisplay('list')}>列表</button>
  </div>;
  return <div className="yz-x-library yz-professional-catalogue" data-surface={surface}>
    <div className="yz-x-library-tools">
      {surface==='library'&&<button type="button" onClick={onReturn}>返回工作台</button>}
      {plansEnabled&&<nav className="yz-professional-tabs" aria-label="专业目录视图">
        <button type="button" aria-pressed={!showPlans} onClick={()=>setView('directory')}>专业参数</button>
        <button type="button" aria-pressed={showPlans} onClick={()=>setView('plans')}>已存方案</button>
      </nav>}
      <label>{showPlans?'搜索已存方案':'搜索专业库'} <input type="search"
        placeholder={showPlans?'方案名称、用途或分类':'名称、预设或参数'} value={search}
        onChange={event=>setSearches({...searches,[searchKey]:event.target.value})}/></label>
      {(!plansEnabled||showPlans)&&<button type="button" onClick={onTemplates} disabled={!!unavailableReason}>打开方案库</button>}
      {hasHostDirectory&&!showPlans&&<button type="button" disabled={!active||!!unavailableReason} onClick={()=>setRefresh(value=>value+1)}>刷新目录</button>}
      {displayOptions}
      {unavailableReason&&<p role="status">{unavailableReason}</p>}
    </div>
    {showPlans?<div className="yz-professional-plans">
      <section className="yz-x-library-directory" aria-label="已存方案目录">
        {standalone&&<h2 className="yz-professional-pane-heading">已存方案 <span>{resultCount} 项</span></h2>}
        <div className="yz-professional-results" data-display={standalone?display:undefined}>
          {plans.length?plans.map(plan=><button type="button" key={plan.kind+'/'+plan.id+'/'+plan.version}
            aria-pressed={!!recipe&&sameRecipe(plan,recipe)} onClick={()=>setRecipe({id:plan.id,kind:plan.kind,version:plan.version})}>
            <strong>{plan.name}</strong><span>{plan.category} · v{plan.version}</span>
          </button>):<p role="status">没有符合条件的已存方案。</p>}
        </div>
      </section>
      <section className="yz-x-inspector" aria-labelledby={headingId}>
        <h2 id={headingId}>{chosen?.name??'方案详情'}</h2>
        {chosen&&templateTarget?<><p>v{chosen.version}{chosen.description?' · '+chosen.description:''}</p>
          {chosen.photography&&<ul>{chosen.photography.modules.map(m=><li key={m.id}>
            {catalogue.find(entry=>entry.library.owner===m.id)?.name??directory.find(entry=>entry.id===m.id)?.name??m.id} · {m.libraryVersion}
          </li>)}</ul>}
          <div className="actions">
            <button type="button" disabled={!!unavailableReason} onClick={()=>onInspectTemplate?.({id:chosen.id,kind:chosen.kind,version:chosen.version})}>查看与核对方案</button>
            {surface==='library'&&onTrial&&<button type="button" disabled={!!unavailableReason}
              data-yz-return-focus={professionalTrialFocusKey(templateTarget)}
              onClick={event=>onTrial(templateTarget,event.currentTarget)}>返回工作台预览试拍</button>}
          </div>
        </>:<p role="status">{revised?'所选方案已更新，请重新选择版本。':'请选择一份方案。'}</p>}
      </section>
    </div>:<div className="yz-x-library-grid">
      <nav className="yz-x-library-categories" aria-label="专业库分类">
        {standalone&&<h2 className="yz-professional-pane-heading">专业库分类</h2>}
        <button type="button" aria-pressed={!category} onClick={()=>setCategory('')}>全部</button>
        {sections.map(section=><button key={section.name} type="button" aria-pressed={category===section.name}
          onClick={()=>setCategory(section.name)}>{section.name}</button>)}
      </nav>
      <section className="yz-x-library-directory" aria-label="专业库目录">
        {standalone&&<h2 className="yz-professional-pane-heading">专业参数 <span>{resultCount} 项</span></h2>}
        <div className="yz-professional-results" data-display={standalone?display:undefined}>
          {visible.length?visible.map(row=><button key={row.id} type="button" aria-pressed={selected?.id===row.id}
            onClick={()=>{setSelectedId(row.id);setFocus(undefined);}}><strong>{row.name}</strong><span>{row.category}</span></button>)
            :<p role="status">没有符合条件的专业库。</p>}
        </div>
      </section>
      {selected&&<section className="yz-x-inspector" aria-label="专业库详情">
        <h2>{exact?.name??selected.name}</h2>
        {exact&&<p>当前库 {exact.library.libraryVersion} · 配置修订 {exact.library.ownerRevision}
          {' · '+exact.fields.length+' 个字段 · '+exact.presets.length+' 个预设'}</p>}
        {capability&&!current&&<p role="status">正在读取当前专业库…</p>}
        {selected.library&&<p>{useNotes[selected.id]}</p>}
        {exact&&exactKey&&<>
          <label className="yz-professional-picker">{onTrial?'返回工作台时定位':'选择当前版本的字段或预设'}
            <select value={focusId} onChange={event=>setFocus(event.target.value
              ?{owner:exact.library.owner,key:exactKey,value:event.target.value}:undefined)}>
            <option value="">当前参数库</option>
            <optgroup label="专业字段">{exact.fields.map(field=><option key={field.id} value={'field:'+field.id}>
              {field.name} · {field.id}{field.layer?'（按实例）':''}
            </option>)}</optgroup>
            <optgroup label="具体预设">{exact.presets.map(preset=><option key={preset.id} value={'preset:'+preset.id}>
              {preset.name} · {preset.id}</option>)}</optgroup>
          </select></label>
          {focusExpired&&<p role="status">所选字段或预设所属修订已更新，请重新选择。</p>}
          {field?.layer&&<p>可查看参数知识。精确定位或试拍前请在原配置器选择实例。</p>}
          {onTrial&&<button type="button" disabled={!!unavailableReason||!target}
            data-yz-return-focus={target?professionalTrialFocusKey(target):undefined}
            onClick={event=>{if(target)onTrial(target,event.currentTarget);}}>返回工作台预览试拍</button>}
          {definition&&<LibraryKnowledge library={definition} focusId={focusId}/>}
          {!definition&&<p role="status">{definitionIssue??'正在读取当前版本的字段与知识…'}</p>}
        </>}
        {!exact&&selected.library&&<details><summary>内置定义 · {selected.library.version}</summary>
          <LibraryKnowledge library={selected.library} focusId=""/>
        </details>}
        {selected.id===ART_STYLE_ID&&<>
          <p>原生版本 {ART_STYLE_VERSION} · {artSchemes.length} 套技法 · {Object.keys(artVariables).length} 项词汇</p>
          <p>技法、作用区域、借用属性和授权分别确认。查看或定位技法不会改变人物保护或文字许可。</p>
          <label className="yz-professional-picker">选择艺术技法 <select value={chosenArt?.presetId??''}
            onChange={event=>setArtSelection(event.target.value)}>
            <option value="">请选择</option>
            {visibleArt.map(row=><option key={row.presetId} value={row.presetId}>
              {row.name} · {row.presetId}</option>)}
          </select></label>
          {chosenArt&&<div className="yz-professional-selection">
            <h3>{chosenArt.name}</h3><p>{chosenArt.observation}</p>
            <p>原生模式 {chosenArt.modes.map(mode=>artModes[mode]).join('、')}</p>
            <dl className="yz-professional-knowledge">{chosenArt.fields.map(row=><div key={row.fieldId}>
              <dt>{row.name} · {row.fieldId}{chosenArt.borrowable.includes(row.fieldId)?' · 可借用属性':''}</dt>
              <dd>{row.options.map(option=>(option.id===row.defaultOption?'默认 ':'')+option.name+' · '+option.id).join('；')}</dd>
            </div>)}</dl>
          </div>}
          <details><summary>原生技法方案</summary><ul>{visibleArt.map(row=>
            <li key={row.presetId}>{row.name} · {row.observation}</li>)}</ul></details>
          <details><summary>艺术词汇索引</summary>
            <p>本索引列出定义。可编辑字段按所选技法和当前目标显示。</p>
            <ul>{(matchingVocabulary.length?matchingVocabulary:Object.entries(artVariables)).map(([id,label])=>
              <li key={id}>{id} · {label}</li>)}</ul>
          </details>
        </>}
        {selected.id===lookId&&<>
          <p>人像摄影、局部技法和相册版式分别显示。可采用范围以原编辑器的逐项预览为准。</p>
          {readLook&&!lookCatalogue&&<p role="status">{lookRead?.key===stamp&&lookRead.error||'正在读取人像风格目录…'}</p>}
          {lookCatalogue&&<>
            <p>当前可见 {lookCatalogue.looks.length} 项</p>
            <label className="yz-professional-picker">选择当前风格版本 <select value={chosenLook?.id??''} onChange={event=>{
              const item=matchingLooks.find(row=>row.id===event.target.value);
              setLookSelection(item?{id:item.id,revision:item.revision}:undefined);
            }}>
              <option value="">请选择</option>
              {matchingLooks.map(item=><option key={item.id} value={item.id}>{item.title} · {item.id} · {item.revision.split('.')[0]}</option>)}
            </select></label>
            {lookExpired&&<p role="status">所选风格版本已更新，请重新选择。</p>}
            {chosenLook&&<div className="yz-professional-selection">
              <h3>{chosenLook.title}</h3>
              <p>{[catalogCategory(chosenLook),catalogAvailability(chosenLook)].filter(Boolean).join(' · ')}</p>
              <p>{chosenLook.description}</p>
              {chosenLook.limitation&&<p>{chosenLook.limitation}</p>}
              <details><summary>完整风格修订</summary><code>{chosenLook.revision}</code></details>
              {isReferenceLook(chosenLook)&&<p>可进入原目录查看参考及限制。</p>}
            </div>}
          </>}
        </>}
        {readIssue&&<p role="status">{readIssue}</p>}
        {onLocate&&locateTarget&&<button type="button" disabled={!active||locating||!!unavailableReason}
          onClick={()=>void locate(locateTarget)}>{locating?'正在核对版本…':'在原配置器定位所选项'}</button>}
        {locateIssue&&<p role="status">{locateIssue}</p>}
        <button type="button" disabled={!!unavailableReason} onClick={()=>{
          if(selected.id===lookId)onPortraitLook();
          else onOpen(selected.id);
        }}>{selected.id===lookId?'打开人像风格目录':'打开原配置器'}</button>
      </section>}
      {standalone&&!selected&&<section className="yz-x-inspector" aria-label="专业库详情">
        <h2>专业库详情</h2><p>清除搜索或切换分类后查看详情。</p>
      </section>}
    </div>}
  </div>;
}
