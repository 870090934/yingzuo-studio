import {useEffect,useId,useRef,useState} from 'react';
import type {AppState} from '../../shared/types';
import {CATEGORY_GROUPS,categoryReversePreview} from '../../shared/category-reverse-preview';
import {Assets} from '../Assets';
import {upload} from '../api';
import {VariableFields,variableDefaults} from '../Controls';
import {AssetImage,ImagePicker,Modal} from '../common';
import {categoryLabels,CategoryReverseRuns,RunPrice} from './CategoryReverseRuns';
import {CategoryTraceView} from './CategoryTraceView';
import {CategoryReverseActions,type ActionOutput} from './CategoryReverseActions';
import {pendingOperations,previewRequest,runOperation,type Batch,type RunPreview} from './client';

type PreviewInput=Parameters<typeof categoryReversePreview>[0];
type OutputMode=PreviewInput['globalMode'];
type Source =
  | {kind:'current'|'library'|'recent'|'saved';id:string}
  | {kind:'upload';id:string;file:File};

const modeLabels:Record<OutputMode,string>={text:'仅提示词',image:'仅图片',both:'图文输出'};
const modes=['text','image','both'] as const;

export interface CategoryReversePanelProps {
 state:AppState;
 presetCategories?:readonly string[];
 onDraftChanged:()=>void;
 onAssetsChanged:()=>void;
}

export function CategoryReversePanel({state,presetCategories=[],onDraftChanged,onAssetsChanged}:CategoryReversePanelProps){
  const [source,setSource]=useState<Source>();
  const [libraryOpen,setLibraryOpen]=useState(false);
  const [fileIssue,setFileIssue]=useState('');
  const [uploadPending,setUploadPending]=useState(false);
  const [fileUrl,setFileUrl]=useState('');
  const sourceAttempt=useRef(0);
  const savingFile=useRef(false);
  const [fileSaving,setFileSaving]=useState(false);
  const [selected,setSelected]=useState<string[]>(()=>presetCategories.filter(id=>categoryLabels.has(id)&&id!=='overall'));
  const [globalMode,setGlobalMode]=useState<OutputMode>('image');
  const [overrides,setOverrides]=useState<Partial<Record<string,OutputMode>>>({});
  const [advanced,setAdvanced]=useState(false);
  const [includeOverallPrompt,setIncludeOverallPrompt]=useState(false);
  const [recipeId,setRecipeId]=useState(state.prefs.quick.reverseTemplateId);
  const [recipeChoices,setRecipeChoices]=useState<Record<string,Record<string,string>>>({});
  const [view,setView]=useState<'category'|'overall'>('category');
  const [resultId,setResultId]=useState('');
  const [message,setMessage]=useState('');
  const [checked,setChecked]=useState<{signature:string;result:RunPreview}>();
  const [checking,setChecking]=useState(false);
  const [starting,setStarting]=useState(false);
  const [startReview,setStartReview]=useState(false);
  const [startError,setStartError]=useState('');
  const [readVersion,setReadVersion]=useState(0);
  const [actionOutputs,setActionOutputs]=useState<ActionOutput[]>([]);
  const submitting=useRef(false);
  const advancedId=useId(),modeGroup=useId();
  const sourceTitle=useId(),choicesTitle=useId(),resultsTitle=useId();

  const localFile=source?.kind==='upload'?source.file:undefined;
  useEffect(()=>{
    if(!localFile){setFileUrl('');return;}
    const url=URL.createObjectURL(localFile);
    setFileUrl(url);
    return ()=>URL.revokeObjectURL(url);
  },[localFile]);
  useEffect(()=>()=>{sourceAttempt.current++;},[]);

  const assets=state.assets.filter(asset=>!asset.deletedAt);
  const currentAsset=assets.find(asset=>asset.id===state.draft.sourceId);
  const sourceAsset=source&&source.kind!=='upload'?assets.find(asset=>asset.id===source.id):undefined;
  const works=new Set(state.creations.filter(creation=>!creation.snapshot.preparation).map(creation=>creation.assetId));
  const recent=assets.filter(asset=>asset.kind==='result'&&works.has(asset.id))
    .sort((left,right)=>right.createdAt-left.createdAt).slice(0,16);
  const recipes=state.templates.filter(template=>template.kind==='reverse'&&!template.deletedAt)
    .sort((left,right)=>left.sortOrder-right.sortOrder);
  const recipe=recipes.find(template=>template.id===recipeId);
  const variables=includeOverallPrompt&&recipe?variableDefaults(recipe,recipeChoices[recipe.id]??
    (recipe.id===state.prefs.quick.reverseTemplateId?state.prefs.quick.variables:{})):undefined;
  const history=sourceAsset?state.jobs.filter(job=>job.kind==='reverse'&&job.status==='done'&&
    job.snapshot.sourceId===sourceAsset.id&&!job.snapshot.reverseMode&&!job.snapshot.professionalReverse&&!!job.reversePrompt?.trim())
    .sort((left,right)=>right.updatedAt-left.updatedAt):[];
  const existingResult=history.find(job=>job.id===resultId)??history[0];
  const sourcePreview=source?.kind==='upload'?{id:source.id,name:source.file.name}:
    sourceAsset?{id:sourceAsset.id,name:sourceAsset.name}:undefined;
  const categories=CATEGORY_GROUPS.flatMap(group=>group.items.filter(item=>selected.includes(item.id)).map(item=>item.id));
  const activeOverrides:Record<string,OutputMode>={};
  for(const id of categories){
    const mode=overrides[id];
    if(mode)activeOverrides[id]=mode;
  }
  const input:PreviewInput={source:sourcePreview,categories,globalMode,overrides:activeOverrides,includeOverallPrompt,
    recipe:includeOverallPrompt&&recipe?{id:recipe.id,version:recipe.version,name:recipe.name}:undefined};
  const signature=JSON.stringify([input,variables]);
  const preflight=checked?.signature===signature?checked.result:undefined;

  async function checkPlan(){
    if(checking)return;
    setChecking(true);setStartError('');
    try{
      const offline=categoryReversePreview(input);
      let result:RunPreview={previewId:'',previewDigest:'',...offline,unit:null};
      if(sourceAsset&&!offline.issues.length){
        try{result=await previewRequest(sourceAsset.id,input,variables);}
        catch(error){
          const issue=error instanceof Error?error.message:'未能读取宿主预检。';
          result={...result,issues:[...result.issues,issue]};
        }
      }else if(localFile){
        result={...result,issues:[...result.issues,'临时本地图没有持久来源编号，仅供预览。']};
      }
      setChecked({signature,result});
    }finally{setChecking(false);}
  }

  async function confirmStart(){
    if(!sourceAsset||!preflight?.canDispatch||submitting.current||pendingOperations(sourceAsset.id).length)return;
    submitting.current=true;setStarting(true);setStartError('');setStartReview(false);
    try{
      await runOperation<Batch>(sourceAsset.id,{op:'start',previewId:preflight.previewId,previewDigest:preflight.previewDigest});
      setView(categories.length?'category':'overall');
    }catch(error){
      setStartError(error instanceof Error?error.message:'结果待核对，请查询原操作。');
    }finally{
      submitting.current=false;setStarting(false);setChecked(undefined);setReadVersion(value=>value+1);
    }
  }

  function chooseSource(next:Source){
    sourceAttempt.current++;
    setSource(next);
    setFileIssue('');
    setUploadPending(false);
    setLibraryOpen(false);
    setResultId('');
    setActionOutputs([]);
    setMessage('');
    setChecked(undefined);
  }

  async function chooseFile(file:File){
    const attempt=++sourceAttempt.current;
    setFileIssue('');
    setUploadPending(true);
    try{
      const image=await createImageBitmap(file);
      image.close();
      if(attempt===sourceAttempt.current)chooseSource({kind:'upload',id:crypto.randomUUID(),file});
    }catch{
      if(attempt===sourceAttempt.current)setFileIssue('无法读取这张图片，请选择有效的 PNG、JPEG 或 WebP。');
    }finally{
      if(attempt===sourceAttempt.current)setUploadPending(false);
    }
  }

  async function saveLocalSource(){
    if(!localFile||savingFile.current)return;
    const attempt=++sourceAttempt.current;
    savingFile.current=true;
    setFileSaving(true);
    setFileIssue('');
    try{
      const id=await upload(localFile,localFile.name,false);
      if(attempt===sourceAttempt.current)chooseSource({kind:'saved',id});
      onAssetsChanged();
    }catch(error){
      if(attempt===sourceAttempt.current)setFileIssue(error instanceof Error?error.message:'未能保存本地样片。');
    }finally{
      savingFile.current=false;
      setFileSaving(false);
    }
  }

  function setOverride(id:string,mode:OutputMode|undefined){
    setChecked(undefined);
    setOverrides(values=>{
      const next={...values};
      if(mode===undefined)delete next[id];
      else next[id]=mode;
      return next;
    });
  }

  async function copyExisting(){
    if(!existingResult?.reversePrompt)return;
    try{
      await navigator.clipboard.writeText(existingResult.reversePrompt);
      setMessage('已复制整体反推原文。');
    }catch{
      setMessage('复制失败，可手动选择原文。');
    }
  }

  return <div className="category-reverse-panel">
    <p className="muted">按实际能力预检。只有隔离离线通道可在本面板运行测试任务。</p>
    <div className="category-reverse-grid">
      <section aria-labelledby={sourceTitle}>
        <h3 id={sourceTitle}>来源</h3>
        <p className="muted">每次选择一张图。</p>
        <div className="category-reverse-source-actions">
          <button type="button" className="button" aria-pressed={source?.kind==='current'&&source.id===currentAsset?.id}
            disabled={!currentAsset} onClick={()=>{if(currentAsset)chooseSource({kind:'current',id:currentAsset.id});}}>使用当前样片</button>
          <ImagePicker disabled={uploadPending} onFiles={files=>void chooseFile(files[0])}>选择本地图</ImagePicker>
          <button type="button" className="button" onClick={()=>setLibraryOpen(true)}>从资产库选择</button>
        </div>
        {localFile&&<div>
          <small className="muted">本地图仅在当前面板临时预览。</small>
          <button type="button" className="button small" disabled={fileSaving||uploadPending}
            onClick={()=>void saveLocalSource()}>{fileSaving?'正在保存样片…':'保存为样片并用作本次来源'}</button>
        </div>}
        <label className="field">
          <span className="field-label">最近成片</span>
          <select value={source?.kind==='recent'?sourceAsset?.id??'':''} disabled={!recent.length}
            onChange={event=>{if(event.target.value)chooseSource({kind:'recent',id:event.target.value});}}>
            <option value="">{recent.length?'选择最近成片':'暂无成片'}</option>
            {recent.map(asset=><option key={asset.id} value={asset.id}>{asset.name}</option>)}
          </select>
        </label>
        {fileIssue&&<p role="alert">{fileIssue}</p>}
        {sourcePreview?<figure className="category-reverse-source">
          {localFile?(fileUrl&&<img src={fileUrl} alt={localFile.name}/>):<AssetImage id={sourceAsset?.id} alt={sourcePreview.name}/>}
          <figcaption>{sourcePreview.name}</figcaption>
        </figure>:<p className="muted">{source?'所选来源已不可用。':'尚未选择来源。'}</p>}
      </section>

      <section aria-labelledby={choicesTitle}>
        <h3 id={choicesTitle}>分类与输出</h3>
        <label className="check">
          <input type="checkbox" checked={includeOverallPrompt} onChange={event=>{setIncludeOverallPrompt(event.target.checked);setChecked(undefined);}}/>
          整体提示词反推
        </label>
        {includeOverallPrompt&&<><label className="field">
          <span className="field-label">整体反推配方</span>
          <select value={recipe?.id??''} onChange={event=>{setRecipeId(event.target.value);setChecked(undefined);}}>
            <option value="">选择原反推配方</option>
            {recipes.map(template=><option key={template.id} value={template.id}>{template.name} · v{template.version}</option>)}
          </select>
        </label>
          {recipe&&variables&&<VariableFields template={recipe} values={variables} onChange={values=>{
            setRecipeChoices(items=>({...items,[recipe.id]:values}));setChecked(undefined);
          }}/>}
        </>}
        <fieldset>
          <legend>全局输出方式</legend>
          <div className="category-reverse-modes">{modes.map(mode=><label key={mode} className="check">
            <input type="radio" name={modeGroup} checked={globalMode===mode}
              onChange={()=>{setGlobalMode(mode);setChecked(undefined);}}/>
            {modeLabels[mode]}
          </label>)}</div>
        </fieldset>
        <div className="category-reverse-toggle">
          <button type="button" className="button small" aria-expanded={advanced} aria-controls={advancedId}
            onClick={()=>setAdvanced(value=>!value)}>{advanced?'收起高级选项':'高级选项'}</button>
          <small className="muted">{categories.length} 项已选 · {Object.keys(activeOverrides).length} 项覆盖</small>
        </div>
        <div hidden={advanced}>{CATEGORY_GROUPS.map(group=><fieldset key={group.label}>
          <legend>{group.label}</legend>
          <div className="category-reverse-modes">{group.items.map(item=><label key={item.id} className="check">
            <input type="checkbox" checked={selected.includes(item.id)} onChange={event=>{
              const selectedNow=event.target.checked;
              setSelected(values=>selectedNow?[...values,item.id]:values.filter(id=>id!==item.id));
              setChecked(undefined);
            }}/>
            {item.name}
          </label>)}</div>
        </fieldset>)}</div>
        <div id={advancedId} hidden={!advanced}>
          {!categories.length&&<p className="muted">先在常规视图勾选分类。</p>}
          {categories.map(id=><div className="category-reverse-override" key={id}>
            <label className="field">
              <span className="field-label">{categoryLabels.get(id)}输出方式</span>
              <select value={overrides[id]??''} onChange={event=>setOverride(id,event.target.value?(event.target.value as OutputMode):undefined)}>
                <option value="">继承全局（{modeLabels[globalMode]}）</option>
                {modes.map(mode=><option key={mode} value={mode}>{modeLabels[mode]}</option>)}
              </select>
            </label>
            {overrides[id]&&<button type="button" className="text-button" onClick={event=>{event.currentTarget.parentElement?.querySelector('select')?.focus();setOverride(id,undefined);}}>恢复全局</button>}
          </div>)}
        </div>
      </section>

      <section aria-labelledby={resultsTitle}>
        <h3 id={resultsTitle}>结果</h3>
        <div className="category-reverse-modes" role="group" aria-label="结果视图">
          <button type="button" className="button small" aria-pressed={view==='category'} onClick={()=>setView('category')}>分类素材</button>
          <button type="button" className="button small" aria-pressed={view==='overall'} onClick={()=>setView('overall')}>提示词结果</button>
        </div>
        {view==='category'?<>
          <p className="muted">暂无分类结果。</p>
          <CategoryTraceView/>
        </>:existingResult?<>
          <p className="muted">已有整体反推 · 来源编号 {existingResult.snapshot.sourceId??'未记录'}</p>
          <label className="field">
            <span className="field-label">已有反推记录</span>
            <select value={existingResult.id} onChange={event=>{setResultId(event.target.value);setMessage('');}}>
              {history.map(job=><option key={job.id} value={job.id}>
                {job.snapshot.reverseTemplate?.name??'配方未记录'} · {new Date(job.updatedAt).toLocaleString()}
              </option>)}
            </select>
          </label>
          <p>{existingResult.snapshot.reverseTemplate?[
            existingResult.snapshot.reverseTemplate.name,'v'+existingResult.snapshot.reverseTemplate.version,
          ].join(' · '):'原配方未记录'}</p>
          <pre className="prompt-record">{existingResult.reversePrompt}</pre>
          <button type="button" className="button small" onClick={()=>void copyExisting()}>复制已有正文</button>
          {message&&<p role="status">{message}</p>}
        </>:<p className="muted">此来源暂无已完成的旧整体反推。</p>}
        <CategoryReverseRuns key={sourceAsset?.id??'none'} sourceAssetId={sourceAsset?.id} view={view}
          refreshVersion={readVersion} onDraftChanged={onDraftChanged}
          onChooseOutput={item=>setActionOutputs(values=>values.some(value=>value.output.outputId===item.output.outputId)?values:[...values,item])}/>
      </section>
    </div>


    {sourceAsset&&<CategoryReverseActions key={sourceAsset.id} sourceAssetId={sourceAsset.id} outputs={actionOutputs}
      removeOutput={id=>setActionOutputs(values=>values.filter(item=>item.output.outputId!==id))} onDraftChanged={onDraftChanged}/>}

    <div className="category-reverse-preflight">
      <button type="button" className="primary" disabled={checking||starting} onClick={()=>void checkPlan()}>预检调用及费用</button>
      {checked&&!preflight&&<p role="status">选项已变化，请重新预检。</p>}
      {preflight&&<div role="status" className="category-reverse-preview">
        <p><strong>{preflight.canDispatch?'离线预检通过':'当前不可派发'}</strong></p>
        <RunPrice preview={preflight}/>
        {preflight.issues.length>0&&<ul>{preflight.issues.map((issue,index)=><li key={index}>{issue}</li>)}</ul>}
        {!!preflight.rows?.length&&<ul>{preflight.rows?.map(row=><li key={row.id}>
          <strong>{row.id==='overall'?'整体提示词反推':categoryLabels.get(row.id)??row.id}</strong> · {modeLabels[row.mode]}{row.explicit?'（已覆盖）':''} · 调用数 {row.plannedCalls??'未知'}。{row.reason}
        </li>)}</ul>}
      </div>}
    </div>

    {preflight?.canDispatch&&sourceAsset&&<button type="button" className="primary"
      disabled={starting||pendingOperations(sourceAsset.id).length>0} onClick={()=>setStartReview(true)}>核对离线任务</button>}
    {startError&&<p role="alert">{startError}</p>}
    {startReview&&preflight?.canDispatch&&<Modal title="确认运行离线任务" onClose={()=>setStartReview(false)}>
      <RunPrice preview={preflight}/>
      <button type="button" className="primary" disabled={starting} onClick={()=>void confirmStart()}>确认运行离线任务</button>
    </Modal>}
    {libraryOpen&&<Modal title="选择分类反推来源" wide onClose={()=>setLibraryOpen(false)}>
      <Assets state={state} pick={id=>chooseSource({kind:'library',id})} activeId={sourceAsset?.id}/>
    </Modal>}
  </div>;
}
