import {CategoryPrompts} from './category-reverse/CategoryPrompts';
import {templateSaveDigest,validTemplateSaveKey,type TemplateSaveKey,type TemplateSaveSource,type TemplateSaveReceipt} from '../shared/template-save';
import {sha256} from '../shared/sha256';
import {TemplateVariableType} from './TemplateVariableType';
import {RecipeFlowCheck} from './RecipeFlowCheck';
import {RecipeInspection,type RecipeIdentity} from './RecipeInspection';
import {useRef,useState} from 'react';
import type {AppState,Template,WorkbenchDraft} from '../shared/types';
import {MAX_PROMPT_LENGTH} from '../shared/types';
import {Empty,Field,Icon,splitList} from './common';
import {downloadBlob,rpc} from './api';
import {paletteReviewNote,photographyReviewNote} from '../shared/photography-registry';
import {exportTemplateFile,readTemplateFile,readoptHistoricalPalette,unmatchedPaletteModules,validateCurrentTemplate} from './template-file';
import {legacyPreserveSelection,normalizePreserveSelection} from '../shared/requirements';
import {PreserveEditor,preserveError,preserveOptionsFor} from './PreserveEditor';
import {draftSignature} from '../shared/draft-comparison';
import {RecipeAdoptionReview} from './experience/RecipeAdoptionReview';
import {TemplateCoverControl} from './TemplateCoverControl';
import {GenerationRecipeFields} from './experience/GenerationRecipeFields';
import {canOpenLocalAssetWorkbench} from './localAssetWorkbench';
import {PreparationSettings} from './PreparationSettings';
import {FunctionSettings} from './EvolinkSettings';
import {Settings} from './Settings';
import type {ImageFunction} from '../shared/function-bindings';
import {recipeCategories,templateCategory,type RecipeCategory} from './recipe-categories';
function TemplatePreserve({template,onChange,disabled}:{template:Template;onChange:(patch:Partial<Template>)=>void;disabled:boolean}){const value=normalizePreserveSelection(template.preserveFrom??legacyPreserveSelection(template.preserve));const [options,setOptions]=useState(()=>preserveOptionsFor(value));return <PreserveEditor value={value} options={options} onOptionsChange={setOptions} onChange={preserveFrom=>onChange({preserveFrom,preserve:[...new Set([...preserveFrom.identity,...preserveFrom.reference])]})} disabled={disabled} mode={template.mode}/>;}
export function blankTemplate(kind:Template['kind']):Template{return {id:'',kind,name:'',description:'',category:'自定义',instruction:'',preserve:[],change:[],variables:[],mode:'reference',count:1,ratio:'3:4',batch:'variants',identityStrategy:'inherit',version:0,sortOrder:0,isDefault:false,createdAt:0,updatedAt:0};}
const pendingSaveSlot='workbench.template.save.v1';
type PendingSave={key:TemplateSaveKey;form:Template;source?:TemplateSaveSource};
function getPendingSave():PendingSave|undefined{
 try{const record=JSON.parse(sessionStorage.getItem(pendingSaveSlot)??'null') as PendingSave|null;
  if(record&&validTemplateSaveKey(record.key)&&['generation','body'].includes(record.form?.kind))return record;
 }catch{/* Older workbench tabs have no pending save. */}
}
export function Templates({state,notify,initialKind='reverse',initialCategory,initialFunction,initialTemplate,initialInspection,onUseRecipe,onUseBody,onUseExact,onScheme,persistedDraft,onRefresh}:{
 state:AppState;notify:(text:string,error?:boolean)=>void;initialKind?:Template['kind'];initialTemplate?:Template;initialInspection?:RecipeIdentity;
 initialCategory?:RecipeCategory;initialFunction?:ImageFunction;onRefresh:()=>Promise<void>;
 onScheme?:(id:string)=>void;onUseRecipe?:(id:string)=>Promise<void>;onUseBody?:(id:string)=>Promise<void>;
 onUseExact?:(identity:RecipeIdentity,expectedDraft:WorkbenchDraft)=>Promise<void>;
 persistedDraft?:WorkbenchDraft;
}){
 const [pendingSave,setPendingSave]=useState<PendingSave|undefined>(()=>onUseExact?getPendingSave():undefined);
 const [copySource,setCopySource]=useState<TemplateSaveSource|undefined>(pendingSave?.source);
 const [category,setCategory]=useState<RecipeCategory>(initialCategory??initialKind);
 const kind=templateCategory(category)?category:initialKind;
 const [edit,setEdit]=useState<Template|undefined>(pendingSave?.form??initialTemplate);const [query,setQuery]=useState('');const [busy,setBusy]=useState(false);const fileInput=useRef<HTMLInputElement>(null);
 const [inspection,setInspection]=useState<RecipeIdentity|undefined>(initialInspection);
 const [adoption,setAdoption]=useState<{target:Template;expectedDraft:WorkbenchDraft;prior?:Template}>();
 const [history,setHistory]=useState<{template:Template;missing:string[];moduleError?:string}>();
 const perform=async(fn:()=>Promise<unknown>,message?:string)=>{setBusy(true);try{await fn();if(message)notify(message);}catch(e){notify((e as Error).message,true);}finally{setBusy(false);}};
 const update=(patch:Partial<Template>)=>setEdit(edit?{...edit,...patch}:undefined);
 const exportOne=(t:Template)=>downloadBlob(exportTemplateFile(t),`${t.name}.json`);
 const review=async(t:Template,action:()=>unknown)=>{
  if(t.photography){
   try{await validateCurrentTemplate(t);}
   catch(e){setHistory({template:t,missing:[],moduleError:(e as Error).message});return;}
  }
  const missing=await unmatchedPaletteModules(t);
  if(missing.length){setHistory({template:t,missing});return;}
  await action();
 };
 async function importOne(file:File){
  const result=await readTemplateFile(file);
  setCategory(result.template.kind);
  if(result.missing.length)setHistory(result);
  else {setEdit(result.template);notify('方案已读入，检查后点击保存');}
 }
 const useTemplate=(edit?.kind??inspection?.kind??kind)==='body'?onUseBody:onUseRecipe;
 function findExact({id,kind,version}:RecipeIdentity){
  return state.templates.find(item=>item.id===id&&item.kind===kind&&item.version===version&&!item.deletedAt);
 }
 function adoptionFor(template:Template){
  const selected=template.kind==='body'?state.draft.inputs?.bodyTemplateId:state.draft.inputs?.generationRecipeId;
  return {target:structuredClone(template),expectedDraft:structuredClone(persistedDraft??state.draft),
   prior:state.templates.find(item=>item.id===selected&&!item.deletedAt)};
 }
 function selectTemplate(template:Template){
  if(!onUseExact){
   const apply=template.kind==='body'?onUseBody:onUseRecipe;
   if(apply)void perform(()=>apply(template.id));
   return;
  }
  setAdoption(adoptionFor(template));
 }
 const adoptionInvalid=adoption&&(!state.templates.some(item=>item.id===adoption.target.id&&
  item.kind===adoption.target.kind&&item.version===adoption.target.version&&!item.deletedAt)
  ?'此方案版本已变化或已移除，请回到方案库重新选择。'
  :draftSignature(adoption.expectedDraft)!==draftSignature(persistedDraft??state.draft)?'当前工作台已变化，请重新核对差异。':undefined);
 function finishPending(op:string){
  if(getPendingSave()?.key.operationId===op)sessionStorage.removeItem(pendingSaveSlot);
  setPendingSave(current=>current?.key.operationId===op?undefined:current);
 }
 async function recoverSave(){
  if(!pendingSave)return;
  const receipt=await rpc<TemplateSaveReceipt|null>('template.checkSave',{key:pendingSave.key});
  if(!receipt){notify('尚未查到该保存原号。编辑内容已保留，可稍后核对。');return;}
  finishPending(receipt.operationId);setEdit(undefined);setCopySource(undefined);
  setCategory(receipt.stored.kind);notify('已按原号确认保存 '+receipt.stored.id+' · v'+receipt.stored.version);
 }
 async function beginCopy(t:Template){
  const digest=await sha256(new TextEncoder().encode(draftSignature(t)));
  setCopySource({id:t.id,kind:t.kind,version:t.version,digest});
  setEdit({...structuredClone(t),id:'',name:t.name+' 副本',isDefault:false});
 }
 const save=async(copy=false,use=false)=>{
  if(!edit||pendingSave)return;
  const expectedAtClick=structuredClone(persistedDraft??state.draft);
  await perform(()=>review(edit,async()=>{
   const preserveFrom=normalizePreserveSelection(edit.preserveFrom??legacyPreserveSelection(edit.preserve));
   const t={...edit,preserveFrom,preserve:[...new Set([...preserveFrom.identity,...preserveFrom.reference])],batch:edit.batch??'variants',...(copy?{id:'',isDefault:false}:{})};
   await validateCurrentTemplate(t);
   if(onUseExact&&(t.kind==='generation'||t.kind==='body')){
    const source=!t.id?copySource:undefined;
    const clearPreparationRoutes=t.kind==='generation'&&!t.preparationRoutes&&
      state.templates.some(existing=>existing.id===t.id&&existing.version===t.version&&!!existing.preparationRoutes);
    const key={operationId:crypto.randomUUID(),digest:await templateSaveDigest(t,source,clearPreparationRoutes)};
    const pending={key,form:t,source};sessionStorage.setItem(pendingSaveSlot,JSON.stringify(pending));setPendingSave(pending);
    const reply=await rpc<{state:'rejected';reason:string}|{state:'recorded';receipt:TemplateSaveReceipt}>('template.saveExact',{template:t,key,derivedFrom:source,...(clearPreparationRoutes?{clearPreparationRoutes:true}:{})});
    finishPending(key.operationId);
    if(reply.state==='rejected')throw Error(reply.reason);
    setEdit(undefined);setCopySource(undefined);
    if(use)await onUseExact(reply.receipt.stored,expectedAtClick);
    notify('方案已保存 · v'+reply.receipt.stored.version);
   }else{
    const saved=await rpc<Template>('template.save',{template:t});
    if(use&&useTemplate)await useTemplate(saved.id);
    setEdit(undefined);notify(copy?'已另存为新方案':'方案已保存，历史任务保留原版本');
   }
  }));
 };
 if(pendingSave)return <section aria-label="核对方案保存"><p>等待核对「{pendingSave.form.name}」的保存结果。</p><button disabled={busy} onClick={()=>void perform(recoverSave)}>按原号核对保存</button></section>;
 if(inspection){
  const {id,kind:inspectionKind,version}=inspection;
  return <><RecipeInspection standalone={!!onUseExact} identity={inspection} templates={state.templates} onBack={()=>setInspection(undefined)}/>
   {findExact(inspection)&&<div className="actions">
    <button className="button" disabled={busy} onClick={()=>{
     const target=findExact(inspection);
     if(target){setInspection(undefined);void perform(()=>review(target,()=>setEdit(structuredClone(target))));}
    }}>配置此版本</button>
    {(inspectionKind==='generation'||inspectionKind==='body')&&(onUseExact||useTemplate)&&
     <button className="primary" disabled={busy} onClick={()=>{
      const target=findExact(inspection);
      if(target){if(onUseExact)setInspection(undefined);selectTemplate(target);}
     }}>应用到当前创作</button>}
   </div>}
   {(inspectionKind==='generation'||inspectionKind==='body')&&canOpenLocalAssetWorkbench()&&
    state.templates.some(t=>t.id===id&&t.version===version&&t.kind===inspectionKind&&!t.deletedAt)&&
    <TemplateCoverControl key={id+':'+version} target={{id,kind:inspectionKind,version}} assets={state.assets}/>}</>;
 }
 if(history){
  const {template,missing,moduleError}=history;
  return <section className="template-editor" aria-label="历史方案只读预览">
   <button className="text-button" disabled={busy} onClick={()=>{setHistory(undefined);setEdit(undefined);}}>返回方案库</button>
   <h3>{template.name} · 只读</h3><p role="status">{moduleError?photographyReviewNote+' '+moduleError:paletteReviewNote}</p>
   <Field label="冻结方案正文"><textarea readOnly value={template.instruction} rows={8}/></Field>
   {template.photography?.modules.map(row=><div key={row.id}>
    {row.text!==undefined&&<Field label={row.id+' · 冻结模块文字'}><textarea readOnly value={row.text}/></Field>}
    {missing.includes(row.id)&&row.choice.adoptedPalette&&<fieldset disabled={busy}>
     <legend>{row.choice.adoptedPalette.palette.name} · 历史版本 v{row.choice.adoptedPalette.revision}</legend>
     <ul>{row.choice.adoptedPalette.palette.colors.map(c=><li key={c.id}>{c.hex} · {c.role} · 权重 {c.weight}</li>)}</ul>
     <p>确认后，会按以上颜色和权重新建本机色板。随后可另存一份方案。</p>
     <button onClick={()=>void perform(async()=>{
      const next=await readoptHistoricalPalette(template,row.id);
      const remaining=missing.filter(id=>id!==row.id);
      if(remaining.length)setHistory({template:next,missing:remaining});
      else{
       next.description=next.description.split('\n').filter(line=>line!==paletteReviewNote&&line!=='采用色板仅保留历史快照，对应资产版本未随备份恢复。').join('\n');
       setHistory(undefined);setEdit(next);notify('已重新采用本机色板，检查后可另存新方案');
      }
     })}>确认按历史快照新建并采用色板</button>
    </fieldset>}
   </div>)}
  </section>;
 }
 const isBody=edit?.kind==='body';
 if(edit&&(edit.kind==='generation'||isBody))return <div className="template-editor generation-recipe-editor">
  <button className="text-button" disabled={busy} onClick={()=>{setCopySource(undefined);setEdit(undefined);}}><Icon name="back"/>返回{isBody?'身材模板库':'生图配方库'}</button>
  <Field label={isBody?"模板名称":"配方名称"}><input aria-label={isBody?"身材模板名称":"生图配方名称"} value={edit.name} maxLength={80} onChange={e=>update({name:e.target.value})}/></Field>
  <Field label={isBody?"身材描述":"整套提示词"}><textarea className="instruction-editor" aria-label={isBody?"身材模板正文":"生图配方正文"} rows={10} maxLength={isBody?24000:MAX_PROMPT_LENGTH} value={edit.instruction} onChange={e=>update({instruction:e.target.value})}/></Field>
  {!isBody&&onUseExact&&canOpenLocalAssetWorkbench()&&<>
   <Field label="方案分类"><input maxLength={60} value={edit.category} onChange={e=>update({category:e.target.value})}/></Field>
   <Field label="用途说明"><input maxLength={1000} value={edit.description} onChange={e=>update({description:e.target.value})}/></Field>
   <GenerationRecipeFields value={edit} disabled={busy} onChange={update}/>
   <p className="muted">{edit.id?'当前 v'+edit.version+' · 更新后保存新版本':'保存为新方案'}</p>
  </>}
  <div className="actions">
   <button className="button small" disabled={busy||!edit.name.trim()||!edit.instruction.trim()} onClick={()=>void save()}>{isBody?'保存模板':'保存配方'}</button>
   {useTemplate&&<button className="primary small" disabled={busy||!edit.name.trim()||!edit.instruction.trim()} onClick={()=>void save(false,true)}>保存并使用</button>}
  </div>
 </div>;
 if(edit)return <div className="template-editor"><button className="text-button" onClick={()=>{setCopySource(undefined);setEdit(undefined);}}><Icon name="back"/>返回{edit.kind==='reverse'?'反推方案':'继续创作模板'}</button><div className="form-grid"><Field label="方案名称"><input value={edit.name} maxLength={80} onChange={e=>update({name:e.target.value})} placeholder={edit.kind==='reverse'?'例如：杂志人像反推':'例如：雨夜街拍组照'}/></Field><Field label="分类"><input value={edit.category} onChange={e=>update({category:e.target.value})}/></Field></div><Field label="用途说明"><input value={edit.description} onChange={e=>update({description:e.target.value})} placeholder="一句话说明适合什么场景"/></Field><Field label={edit.kind==='reverse'?'反推指令与输出要求':'创作指令'} hint="可使用 {{变量名}}，变量只替换文字，不会执行代码。"><textarea className="instruction-editor" rows={7} value={edit.instruction} onChange={e=>update({instruction:e.target.value})} placeholder={edit.kind==='reverse'?'告诉 Codex 要分析哪些要素、如何描述光线与构图、用什么格式输出……':'保留当前人物，将场景改为{{场景}}……'}/></Field><TemplatePreserve key={edit.id} template={edit} onChange={update} disabled={busy}/><Field label="允许变化" hint="不能与上方已选中的保留内容重复；请先取消对应保留标签。"><input value={edit.change.join('，')} onChange={e=>update({change:splitList(e.target.value)})} placeholder="场景，姿势"/></Field><div className="section-heading"><h3>模板变量</h3><button className="text-button" onClick={()=>{const keys=[...edit.instruction.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map(m=>m[1].trim());update({variables:[...new Set(keys)].map(key=>edit.variables.find(v=>v.key===key)??{key,required:true,defaultValue:''})});}}>从指令提取变量</button></div><div className="variable-list">{edit.variables.map((v,i)=><div className="variable-row" key={i}><input aria-label="变量名" value={v.key} onChange={e=>update({variables:edit.variables.map((x,n)=>n===i?{...x,key:e.target.value}:x)})} placeholder="变量名"/><TemplateVariableType variable={v} onChange={item=>update({variables:edit.variables.map((x,n)=>n===i?item:x)})}/><input aria-label={`${v.key}默认值`} value={v.defaultValue} onChange={e=>update({variables:edit.variables.map((x,n)=>n===i?{...x,defaultValue:e.target.value}:x)})} placeholder="默认值（可留空）"/><label className="check"><input type="checkbox" checked={v.required} onChange={e=>update({variables:edit.variables.map((x,n)=>n===i?{...x,required:e.target.checked}:x)})}/>必填</label><button className="icon-button" aria-label="删除变量" onClick={()=>update({variables:edit.variables.filter((_,n)=>i!==n)})}><Icon name="close"/></button></div>)}</div><button className="text-button" onClick={()=>update({variables:[...edit.variables,{key:'',required:true,defaultValue:''}]})}><Icon name="plus"/>添加变量</button>{edit.kind==='continue'&&<><div className="form-grid"><Field label="默认生图模式"><select value={edit.mode} onChange={e=>update({mode:e.target.value as Template['mode']})}><option value="prompt">提示词＋人物卡</option><option value="reference">原图＋人物卡＋提示词</option></select></Field><Field label="人物参考策略"><select value={edit.identityStrategy} onChange={e=>update({identityStrategy:e.target.value as Template['identityStrategy']})}><option value="inherit">继承原作品的人物与版本</option><option value="selected">使用本次选中的人物</option><option value="none">不使用人物卡</option></select></Field></div><Field label="默认多图方式"><select value={edit.batch??'variants'} onChange={e=>update({batch:e.target.value as Template['batch']})}><option value="variants">多个版本</option><option value="series">拍一套 · 不同镜头</option></select></Field><div className="form-grid"><Field label="默认张数"><select value={edit.count} onChange={e=>update({count:Number(e.target.value)})}>{[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n}张</option>)}</select></Field><Field label="默认画幅"><select value={edit.ratio} onChange={e=>update({ratio:e.target.value as Template['ratio']})}>{['3:4','1:1','4:3','9:16','16:9','auto'].map(r=><option key={r} value={r}>{r==='auto'?'自动':r}</option>)}</select></Field></div></>}<label className="check"><input type="checkbox" checked={edit.isDefault} onChange={e=>update({isDefault:e.target.checked})}/>设为默认{edit.kind==='reverse'?'反推方案':'继续创作模板'}</label><div className="actions sticky-actions"><button className="primary" disabled={busy||!!preserveError(normalizePreserveSelection(edit.preserveFrom??legacyPreserveSelection(edit.preserve)))} onClick={()=>void save(false)}><Icon name="check"/>{edit.id?'更新当前方案':'保存新方案'}</button>{edit.id&&<button className="button" disabled={busy||!!preserveError(normalizePreserveSelection(edit.preserveFrom??legacyPreserveSelection(edit.preserve)))} onClick={()=>void save(true)}>另存为新方案</button>}<span className="muted">{edit.id?`保存后新增版本 v${edit.version+1}`:'方案会保存在本机'}</span></div></div>;
 const categoryNav=<nav className="segmented recipe-category-nav" aria-label="配方分类">
  {recipeCategories.map(([id,label])=><button key={id} type="button" className={category===id?'active':''}
    aria-pressed={category===id} onClick={()=>{setCategory(id);setQuery('');}}>{label}</button>)}
 </nav>;
 if(category==='decompose'||category==='white'||category==='sketch')
  return <>{categoryNav}<PreparationSettings key={category} only={category} prefs={state.prefs} notify={notify}/></>;
 if(category==='category-reverse')return <>{categoryNav}<CategoryPrompts prefs={state.prefs} notify={notify}/></>;
 if(category==='functions')
  return <>{categoryNav}<FunctionSettings expanded initialFunction={initialFunction} prefs={state.prefs} notify={notify}/></>;
 if(category==='defaults')
  return <>{categoryNav}<Settings quickOnly state={state} notify={notify} onRefresh={onRefresh}/></>;
 const filtered=state.templates.filter(t=>!t.deletedAt&&(category==='all'||t.kind===kind)&&`${t.name} ${t.description} ${t.category}`.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>a.sortOrder-b.sortOrder);
 return <><input ref={fileInput} hidden type="file" accept="application/json,.json" onChange={e=>{const file=e.target.files?.[0];if(file)void perform(()=>importOne(file));e.target.value='';}}/><div className="toolbar">{categoryNav}<div className="actions"><button className="button small" onClick={()=>fileInput.current?.click()}><Icon name="upload"/>导入</button><button className="primary small" onClick={()=>setEdit(blankTemplate(kind))}><Icon name="plus"/>新建方案</button></div></div><div className="search-input"><Icon name="search"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索名称、分类或用途"/></div><p className="muted">{kind==='reverse'?'普通反推和一键带人物生成都可选择这些方案。更改默认方案后，新任务自动使用新设置。':kind==='generation'?'每套保存一份完整提示词，每次生成选用一套。':kind==='body'?'每套保存一段体型和身体比例描述，可在生图时单独选用。':'在作品上点击“继续创作”即可使用。临时调整只影响本次任务，保存才会更新模板。'}</p><RecipeFlowCheck/><div className="template-list">{filtered.map(t=><article className="template-tile" key={t.id}><div className="template-symbol"><Icon name={t.kind==='reverse'?'search':'spark'} size={22}/></div><div className="template-copy"><h3><button type="button" className="recipe-name-button" onClick={()=>setInspection({id:t.id,kind:t.kind,version:t.version})}>{t.name}</button><span className="tag">{t.category}</span>{t.isDefault&&<span className="tag pink">默认</span>}</h3><p>{t.description||t.instruction.slice(0,85)}</p><span className="muted">v{t.version}{t.variables.length?` · ${t.variables.length}个变量`:''}</span>{t.photography&&<p className="muted">「使用这套」选为本次生图配方；「选择性载入」写回所选配置器。</p>}<div className="actions"><button type="button" className="button small" onClick={()=>setInspection({id:t.id,kind:t.kind,version:t.version})}>只读预检</button>{t.photography&&onScheme&&<button className="button small" disabled={busy} onClick={()=>void perform(()=>review(t,()=>onScheme(t.id)))}>选择性载入摄影组合</button>}{(t.kind==='generation'||t.kind==='body')&&(onUseExact||(t.kind==='body'?onUseBody:onUseRecipe))&&<button className="button small" disabled={busy} onClick={()=>selectTemplate(t)}>使用这套</button>}<button className="button small" disabled={busy} onClick={()=>void perform(()=>review(t,()=>setEdit(structuredClone(t))))}>{[paletteReviewNote,photographyReviewNote].some(note=>t.description?.includes(note))?'查看':'编辑'}</button><button className="text-button" disabled={busy} onClick={()=>void perform(()=>review(t,()=>beginCopy(t)))}>复制</button>{t.kind!=='body'&&!t.isDefault&&<button className="text-button" disabled={busy} onClick={()=>void perform(()=>review(t,async()=>{await rpc('template.default',{id:t.id});notify('默认方案已更新');}))}>设为默认</button>}<button className="text-button" onClick={()=>void perform(async()=>exportOne(t))}>导出</button><button className="icon-button" title="上移" onClick={()=>void perform(()=>rpc('template.move',{id:t.id,direction:-1}))}>↑</button><button className="icon-button" title="下移" onClick={()=>void perform(()=>rpc('template.move',{id:t.id,direction:1}))}>↓</button><button className="icon-button" title="删除方案" onClick={()=>{if(confirm(`删除“${t.name}”？历史作品中的方案快照会保留。`))void perform(()=>rpc('template.delete',{id:t.id}),'方案已删除');}}><Icon name="trash" size={15}/></button></div></div></article>)}</div>{!filtered.length&&<Empty icon="template" title="还没有匹配的方案">{kind==='generation'?'点击“新建方案”保存第一套生图配方。':kind==='body'?'点击“新建方案”保存身材模板。':'新建一套你自己的反推指令或继续创作配方。'}</Empty>}{adoption&&onUseExact&&<RecipeAdoptionReview current={adoption.prior} target={adoption.target}
 invalid={adoptionInvalid} onCancel={()=>setAdoption(undefined)} onConfirm={async()=>{
  const {id,kind,version}=adoption.target;
  await onUseExact({id,kind,version},adoption.expectedDraft);
  setAdoption(undefined);
 }}/>}</>;
}
