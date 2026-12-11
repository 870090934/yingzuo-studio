import {useEffect,useId,useRef,useState,type KeyboardEvent,type ReactNode} from 'react';
import {activeField,changeFoundation,effective,fromPreset,layerContributes,preview,selectAttribute,validateChoice,
  type Choice,type ConfigState,type Fields,type Library,type Variable} from '../../shared/configurator';
import {draftSignature} from '../../shared/draft-comparison';
import type {ParameterBlock} from '../../shared/parameter-blocks';
import {workspaceParameterLibraries,type SavedParameters} from '../../shared/parameter-catalog';
import {professionalNavigationOperation} from '../../shared/professional-navigation';
import {retainLockedFields} from '../../shared/parameter-locks';
import type {Template} from '../../shared/types';
import {rpc} from '../api';
import {Modal} from '../common';
import type {RecipeIdentity} from '../RecipeInspection';
import {ParameterExplanationToggle,ParameterNotes,useParameterExplanations} from '../ParameterHelp';
import './workbench-professional-panel.css';

const tabs=[
  {name:'光影',owner:'lighting',title:'光影方案',fields:['CR','EL','BG']},
  {name:'色彩',owner:'photographic_color',title:'色彩配置',fields:['PC_A01_TONE','PC_C02_THERMAL','PC_C04_CHROMA','PC_C05_CONTRAST']},
  {name:'构图',owner:'camera_variation',title:'构图设置',fields:['aspect_ratio','composition','shot_size','focal_length']},
  {name:'氛围',owner:'scene_styling',title:'氛围与场景',fields:['type','depth','state']},
  {name:'质感',owner:'image_quality',title:'质感与细节',fields:['sharpness','grain','diffusion','exposure']},
] as const;
const lampFields=['LI','LD','LK','LS','LH'];
const libraryFor=(record:SavedParameters)=>record.config.library??workspaceParameterLibraries[record.id];
type ConfigEdit={base:SavedParameters;next:ConfigState;context:string};
function message(error:unknown){return error instanceof Error?error.message:'专业配置暂不可用';}
function fieldLocked(record:SavedParameters,v:Variable){
  const locked=record.config.lockedVariables??[];
  return locked.includes(v.id)||!!v.parent_variable&&locked.includes(v.parent_variable);
}
function displayField(library:Library,fields:Fields,variable:Variable){
  const values=effective(library,fields)[variable.id]??[];
  const custom=fields.custom_values[variable.id];
  if(custom)return custom+(variable.number?.unit?' '+variable.number.unit:'');
  return values.map(id=>variable.options.find(option=>option.id===id)?.name??id).join('、')||'未设置';
}

function ParameterRow({library,variable,fields,disabled,reason,explain,onSelect,onNumber}:{
  library:Library;variable:Variable;fields:Fields;disabled:boolean;reason?:string;explain:boolean;
  onSelect:(ids:string[])=>void;onNumber:(value:string)=>void;
}){
  const [showNumber,setShowNumber]=useState(false);
  const chosen=effective(library,fields)[variable.id]??[];
  const numeric=variable.allow_custom?variable.number:undefined;
  const current=fields.custom_values[variable.id];
  const options=variable.options.filter(option=>option.id!=='@original');
  const fieldText=<span>{variable.name}{reason==='已锁定'&&<small className="yz-pro-lock"> 已锁定</small>}</span>;
  return <div className="yz-pro-field" title={reason}>
    {variable.selection_type==='single'?<div className="yz-pro-field-row">
      {fieldText}
      <div className="yz-pro-field-choice">
        <select aria-label={variable.name} disabled={disabled||!!current&&!numeric}
          value={current?'custom':chosen[0]??''} onChange={event=>{
           if(event.target.value==='custom')setShowNumber(true);
           else onSelect(event.target.value?[event.target.value]:[]);
          }}>
          <option value="">未设置</option>
          {current&&<option value="custom">{displayField(library,fields,variable)}</option>}
          {chosen[0]&&!options.some(option=>option.id===chosen[0])&&<option value={chosen[0]}>保留当前值</option>}
          {options.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}
        </select>
        {numeric&&<button type="button" aria-label={'编辑'+variable.name+'数值'} aria-expanded={showNumber}
          disabled={disabled} onClick={()=>setShowNumber(value=>!value)}>数值</button>}
      </div>
    </div>:<fieldset disabled={disabled} className="yz-pro-options">
      <legend>{variable.name}</legend>
      {options.map(option=><label key={option.id}><input type="checkbox" checked={chosen.includes(option.id)}
        onChange={event=>onSelect(selectAttribute(variable,chosen,option,event.target.checked))}/>{option.name}</label>)}
    </fieldset>}
    {showNumber&&numeric&&<div className="yz-pro-field-row yz-pro-numeric">
      <label>{variable.name}数值<input type="number" aria-label={variable.name+'数值'} disabled={disabled}
        min={numeric.min} max={numeric.max} step={numeric.step} placeholder={numeric.unit} value={current??''}
        onChange={event=>onNumber(event.target.value)}/></label>
      <span>{numeric.unit}</span>
    </div>}
    {explain&&<ParameterNotes v={variable} ids={current?[]:chosen}/>}
  </div>;
}

export function WorkbenchProfessionalPanel({active,blocks,templates,busy,contextKey,onOpenOwner,onOpenPlans,onInspectPlan,
  onPortraitLook,otherActions}:{
  active:boolean;blocks?:readonly ParameterBlock[];templates:readonly Template[];busy?:boolean;contextKey:string;
  onOpenOwner:(id:string)=>void;onOpenPlans:()=>void;onInspectPlan:(identity:RecipeIdentity)=>void;
  onPortraitLook?:()=>void;otherActions?:ReactNode;
}){
  const [tab,setTab]=useState(0),[records,setRecords]=useState<SavedParameters[]>();
  const [edits,setEdits]=useState<Record<string,ConfigEdit|undefined>>({}),[review,setReview]=useState<ConfigEdit>();
  const [issue,setIssue]=useState(''),[progress,setProgress]=useState(false),[revision,setRevision]=useState(0);
  const [lamp,setLamp]=useState('');
  const [explain,setExplain]=useParameterExplanations();
  const requests=useRef(0);
  const saving=useRef(false);
  const tabId=useId();
  const section=tabs[tab],record=records?.find(item=>item.id===section.owner);
  const editing=edits[section.owner];
  const settings=editing?.next??record?.config;
  const library=record&&libraryFor(record);
  const chosenBlock=blocks?.find(block=>block.id===section.owner);
  const groups=templates.filter(template=>template.kind==='generation'&&template.deletedAt===undefined&&template.photography);
  const inhibited=!!busy||progress;
  const guardedReason=section.owner==='scene_styling'?'场景对象与作用范围在完整配置器核对。':
    section.owner==='photographic_color'&&record?.config.choice.adoptedPalette?'此配置绑定已采用色板，请在完整配置器核对。':undefined;
  const editChanged=editing&&draftSignature(editing.base.config)!==draftSignature(editing.next);

  useEffect(()=>{
    if(!active)return;
    const request=++requests.current;
    void rpc<SavedParameters[]>(professionalNavigationOperation,{request:{op:'configurations'}}).then(rows=>{
      if(request===requests.current){setRecords(rows);setIssue('');}
    },error=>{if(request===requests.current)setIssue(message(error));});
    return ()=>{++requests.current;};
  },[active,revision]);

  function selectTab(event:KeyboardEvent<HTMLButtonElement>,index:number){
    const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:
      event.key==='ArrowRight'?(index+1)%tabs.length:event.key==='ArrowLeft'?(index+tabs.length-1)%tabs.length:undefined;
    if(next===undefined)return;
    event.preventDefault();
    setTab(next);
    document.getElementById(tabId+'-tab-'+next)?.focus();
  }

  function update(next:ConfigState){
    if(!record||inhibited||guardedReason)return;
    setEdits(previous=>({...previous,[record.id]:{base:editing?.base??record,next,context:editing?.context??contextKey}}));
    setIssue('');
  }

  function pickPreset(id:string){
    if(!record||!settings||!library)return;
    const preset=library.presets.find(item=>item.id===id);
    if(!preset)return;
    try{
      const incoming=fromPreset(preset);
      if(library.repeat?.kind==='lighting'&&incoming.layers)
        incoming.layers=incoming.layers.map(layer=>layer.instanceId?layer:{...layer,instanceId:crypto.randomUUID()});
      const choice=retainLockedFields(library,settings.choice,incoming,record.config.lockedVariables);
      update({...settings,preset:id,choice});
    }catch(error){setIssue(message(error));}
  }

  const choice=settings?.choice;
  const layers=library&&choice&&section.owner==='lighting'
    ?(choice.layers??[]).filter(layer=>!!layer.instanceId&&layerContributes(library,choice,layer)):[];
  const uniqueLayers=layers.every((layer,index)=>layers.findIndex(item=>item.instanceId===layer.instanceId)===index);
  const selectedLamp=uniqueLayers?(layers.find(item=>item.instanceId===lamp)??layers[0]):undefined;

  function writeField(variable:Variable,ids:string[],value:string,instanceId?:string){
    if(!record||!settings||!library||fieldLocked(record,variable))return;
    const next=instanceId?fromPreset(settings.choice):changeFoundation(library,settings.choice,variable,ids);
    const fields=instanceId?next.layers?.find(layer=>layer.instanceId===instanceId):next;
    if(!fields)return;
    fields.selections[variable.id]=ids;
    if(value)fields.custom_values[variable.id]=value;
    else delete fields.custom_values[variable.id];
    update({...settings,preset:'',choice:next});
  }

  function renderField(id:string,instanceId?:string){
    const v=library?.variables.find(item=>item.id===id);
    const fields=instanceId?selectedLamp:choice;
    if(!record||!library||!v||!fields||!activeField(v,effective(library,fields),fields.custom_values))return null;
    const complex=fields.colors?.[v.id]||v.id==='LK'&&fields.colors?.rgb||fields.custom_values[v.id]&&!v.number;
    const reason=guardedReason??(fieldLocked(record,v)?'已锁定':complex?'请在完整配置器核对自定义或颜色绑定。':undefined);
    return <ParameterRow key={JSON.stringify([id,instanceId])} library={library} variable={v} fields={fields} disabled={inhibited||!!reason} reason={reason} explain={explain}
      onSelect={ids=>writeField(v,ids,'',instanceId)} onNumber={value=>writeField(v,[],value,instanceId)}/>;
  }

  function openReview(){
    if(!editing||!library||!editChanged||inhibited)return;
    try{
      if(editing.context!==contextKey||editing.base.version!==record?.version)throw Error('参数库或当前创作已变化，请重新读取配置。');
      validateChoice(library,editing.next.choice);
      setReview(editing);
    }catch(error){setIssue(message(error));}
  }

  async function saveReview(){
    if(!review||inhibited||saving.current)return;
    if(review.context!==contextKey){setReview(undefined);setIssue('当前创作已变化，请重新读取配置。');return;}
    saving.current=true;
    setProgress(true);
    try{
      const saved=await rpc<SavedParameters>('parameters.save',{id:review.base.id,version:review.base.version,config:review.next,readBack:true});
      setRecords(current=>current?.map(row=>row.id===saved.id?saved:row));
      setEdits(current=>({...current,[saved.id]:undefined}));setReview(undefined);setIssue(saved.config.library?.name?('已保存 '+saved.config.library.name+' 修订 '+saved.version):('已保存配置修订 '+saved.version));
    }catch(error){setReview(undefined);setIssue(message(error));}
    finally{saving.current=false;setProgress(false);}
  }

  const checkLibrary=review&&libraryFor(review.base);
  const compiled=checkLibrary&&review&&preview(checkLibrary,review.next.choice,review.next.compact,review.base.config.lockedVariables);
  const previous=checkLibrary&&review&&preview(checkLibrary,review.base.config.choice,review.base.config.compact,review.base.config.lockedVariables);
  return <div className="yz-pro-panel">
    <div role="tablist" aria-label="专业配置模块" className="yz-pro-tabs">
      {tabs.map((item,index)=><button key={item.owner} id={tabId+'-tab-'+index} type="button" role="tab" aria-selected={tab===index}
        aria-controls={tabId+'-panel'} tabIndex={tab===index?0:-1} onClick={()=>setTab(index)}
        onKeyDown={event=>selectTab(event,index)}>{item.name}</button>)}
    </div>
    <section className="yz-pro-module" id={tabId+'-panel'} role="tabpanel" aria-labelledby={tabId+'-tab-'+tab}>
      <div className="yz-pro-section-head">
        <h3>{section.title}</h3>
        <span title={library&&record?'库版本 '+library.version+' · 配置修订 '+record.version:undefined}>
          {record&&library?'v'+library.version+' / r'+record.version:'读取配置中'}
        </span>
      </div>
      <ParameterExplanationToggle value={explain} onChange={setExplain}/>
      <div className="yz-pro-preset">
        <label>预设<select aria-label={section.name+'预设'} value={settings?.preset??''} disabled={inhibited||!!guardedReason||!library?.presets.length}
           onChange={event=>pickPreset(event.target.value)}>
          <option value="">自定义配置</option>
          {library?.presets.map(preset=><option key={preset.id} value={preset.id}>{preset.name}</option>)}
        </select></label>
        <span data-used={!!chosenBlock} className="yz-pro-use">{chosenBlock?'当前已参与':'当前未参与'}</span>
      </div>
      {section.fields.map(id=>renderField(id))}
      {section.owner==='lighting'&&choice&&<>
        {selectedLamp?<details open className="yz-pro-lamps">
          <summary>光源与光质</summary>
          <label className="yz-pro-field-row">光源实例 <select aria-label="光源实例" value={selectedLamp.instanceId} disabled={inhibited}
            onChange={event=>setLamp(event.target.value)}>
            {layers.map((layer,index)=><option key={layer.instanceId} value={layer.instanceId}>
              {'光源 '+(index+1)+' · '+displayField(library!,layer,library!.variables.find(v=>v.id==='LS')!)}</option>)}
          </select></label>
          {lampFields.map(id=>renderField(id,selectedLamp.instanceId))}
        </details>:<p className="yz-pro-note">{
          !uniqueLayers?'光源实例无法唯一定位，请在完整配置器核对。':effective(library!,choice).LM?.includes('LM10')
            ?'原始光影已锁定。':(choice.layers??[]).some(layer=>!layer.instanceId)
              ?'该配置的光源尚无稳定实例。可重新选择预设，或在完整配置器核对。':'当前配置无可编辑的已启用光源。'}</p>}
      </>}
      {guardedReason&&<p className="yz-pro-note">{guardedReason}</p>}
      {issue&&<p className="yz-pro-note" role="status">{issue}</p>}
      {record&&editChanged&&<div className="yz-pro-actions">
        <button type="button" disabled={inhibited} onClick={()=>setEdits(current=>({...current,[section.owner]:undefined}))}>舍弃本栏改动</button>
        <button type="button" className="yz-pro-primary" disabled={inhibited} onClick={openReview}>预览并保存配置</button>
      </div>}
      <div className="yz-pro-actions">
        <button type="button" disabled={inhibited} onClick={()=>{setEdits(current=>({...current,[section.owner]:undefined}));setRevision(value=>value+1);}}>刷新</button>
        <button type="button" disabled={inhibited} onClick={()=>onOpenOwner(section.owner)}>完整配置器与采用</button>
      </div>
      {chosenBlock&&<details className="yz-pro-current"><summary>当前采用 · {chosenBlock.name}</summary><p>{chosenBlock.text}</p></details>}
    </section>
    <div className="yz-pro-disclosure">
      {tabs.filter((_,index)=>index!==tab).map(item=><button key={item.owner} type="button"
        onClick={()=>setTab(tabs.indexOf(item))}><span>{item.title}</span><span aria-hidden="true">›</span></button>)}
    </div>
    <section className="yz-pro-combinations">
      <div className="yz-pro-section-head"><h3>方案组合（{groups.length}）</h3>
        <button type="button" disabled={inhibited} onClick={onOpenPlans}>展开</button></div>
      {groups.slice(0,3).map(plan=><button type="button" className="yz-pro-plan" key={plan.id} disabled={inhibited}
        onClick={()=>onInspectPlan({id:plan.id,kind:plan.kind,version:plan.version})}>
        <strong>{plan.name}</strong><span>v{plan.version} · {plan.photography!.modules.length} 个摄影模块</span>
      </button>)}
      {!groups.length&&<p className="yz-pro-note">当前没有已保存的摄影组合。</p>}
      {onPortraitLook&&<button type="button" className="yz-pro-plan" disabled={inhibited} onClick={onPortraitLook}>人像风格预览</button>}
      {otherActions&&<details className="yz-pro-other"><summary>其他专业模块</summary>{otherActions}</details>}
    </section>
    {review&&checkLibrary&&compiled&&<Modal title="确认保存专业配置" onClose={()=>{if(!saving.current)setReview(undefined);}}>
      <p>{checkLibrary.name} · 库版本 {checkLibrary.version} · 原配置修订 {review.base.version}</p>
      <p>保存配置器参数。当前创作仍使用已采用的参数。</p>
      <details><summary>保存前参数正文</summary><pre className="prompt-record">{previous?.text||'暂无正文'}</pre></details>
      <h3>保存后的参数正文</h3>
      <pre className="prompt-record">{compiled.text||'此配置暂无可编译正文。'}</pre>
      {!!(compiled.issues.length||compiled.missing.length)&&<p role="status">{[...compiled.issues,...compiled.missing].join('；')}</p>}
      <div className="actions">
        <button type="button" className="button" disabled={progress} onClick={()=>setReview(undefined)}>取消</button>
        <button type="button" className="primary" disabled={progress} onClick={()=>void saveReview()}>确认保存参数</button>
      </div>
    </Modal>}
  </div>;
}
