import {useCallback,useEffect,useEffectEvent,useId,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import type {AppState} from '../../shared/types';
import {DEFAULT_EVOLINK,EVOLINK_MODELS} from '../../shared/evolink';
import {textModels,type CategoryModels} from '../../shared/category-reverse-config';
import {categoryRecipePack,categoryRecipes,imageRecipesFor,isStructuralCategory,recipeImageRatio,selectedImageRecipeIds} from '../../shared/category-reverse-recipes';
import {CATEGORY_GROUPS,categoryReversePreview} from '../../shared/category-reverse-preview';
import {Assets} from '../Assets';
import {dateLabel,rpc,upload} from '../api';
import {findStructureRecipe,structureAnalysisStart} from '../../shared/structure-analysis';
import {VariableFields,variableDefaults} from '../Controls';
import {jobStatusNames} from '../jobDetails';
import {AssetImage,ImagePicker,Modal} from '../common';
import {imageRatio,useImageMasonry} from '../useImageMasonry';
import type {RecentReverseSource} from '../../shared/category-reverse-host';
import {categoryLabels,CategoryReverseRuns} from './CategoryReverseRuns';
import {categoryRequest,clearPending,isDispatchOperation,newPreviewIntent,pendingOperations,previewRequest,reconcileDispatch,runOperation,type Batch} from './client';

type PreviewInput=Parameters<typeof categoryReversePreview>[0];
type OutputMode=PreviewInput['globalMode'];
type Source =
  | {kind:'current'|'library'|'recent'|'saved';id:string}
  | {kind:'upload';id:string;file:File;width:number;height:number};

const modeLabels:Record<OutputMode,string>={text:'仅提示词',image:'仅图片',both:'图文输出'};
const modes=['text','image','both'] as const;
type PlannedTask={id:string;category:string;name:string;track:'image'|'text'};
export interface CategoryReversePanelProps {
 state:AppState;
 presetCategories?:readonly string[];
 initialSourceId?:string;
 onRelations?:(id:string)=>void;
 onStructure?:(sourceId?:string,jobId?:string)=>void;
 onDraftChanged:()=>void;
 onAssetsChanged:()=>void;
 alwaysAdvanced?:boolean;
 renderAssetPicker?:(props:{activeId?:string;onSelect:(id:string)=>void;onClose:()=>void})=>ReactNode;
}

export function CategoryReversePanel({state,presetCategories=[],initialSourceId,onStructure,onRelations,onDraftChanged,onAssetsChanged,alwaysAdvanced=false,renderAssetPicker}:CategoryReversePanelProps){
  const [source,setSource]=useState<Source|undefined>(()=>initialSourceId?{kind:'library',id:initialSourceId}:undefined);
  const [library,setLibrary]=useState<'all'|'recent'>();
  const [fileIssue,setFileIssue]=useState('');
  const [uploadPending,setUploadPending]=useState(false);
  const [fileUrl,setFileUrl]=useState('');
  const panel=useRef<HTMLDivElement>(null);
  const sourceAttempt=useRef(0);
  const savingFile=useRef(false);
  const [fileSaving,setFileSaving]=useState(false);
  const [selected,setSelected]=useState<string[]>(()=>presetCategories.filter(id=>CATEGORY_GROUPS.some(group=>group.items.some(item=>item.id===id))));
  const [globalMode,setGlobalMode]=useState<OutputMode>('image');
  const [overrides,setOverrides]=useState<Partial<Record<string,OutputMode>>>({});
  const [advanced,setAdvanced]=useState(alwaysAdvanced);
  const [expandedCategory,setExpandedCategory]=useState<string>();
  const [includeOverallPrompt,setIncludeOverallPrompt]=useState(false);
  const [includeElementBreakdown,setIncludeElementBreakdown]=useState(false);
  const [imageRecipeIds,setImageRecipeIds]=useState<Record<string,string[]>>({});
  const [includeStructure,setIncludeStructure]=useState(false);
  const [recipeId,setRecipeId]=useState(state.prefs.quick.reverseTemplateId);
  const [recipeChoices,setRecipeChoices]=useState<Record<string,Record<string,string>>>({});
  const [rightView,setRightView]=useState<'plan'|'results'>('plan');
  const [submittedBatch,setSubmittedBatch]=useState<Batch>();
  const [structureJobId,setStructureJobId]=useState<string>();
  const [showLegacy,setShowLegacy]=useState(false);
  const intent=useRef<string|undefined>(undefined);
  const [models,setModels]=useState<CategoryModels>(()=>{
    const prepImg=state.prefs.functionDefaults?.images?.white
      ??state.prefs.functionDefaults?.images?.decompose
      ??state.prefs.functionDefaults?.images?.sketch
      ??state.prefs.evolink
      ??DEFAULT_EVOLINK;
    return {
      text:state.prefs.quick.reverseProvider==='evolink'?'gemini-4-neon':'codex',
      image:state.prefs.quick.provider==='evolink'?prepImg.model:'codex',
    };
  });
  const [starting,setStarting]=useState(false);
  const [startError,setStartError]=useState('');
  const [readVersion,setReadVersion]=useState(0);

  const submitting=useRef(false);
  const treeId=useId(),modeGroup=useId();
  const outputFeedbackId=useId();
  const sourceTitle=useId(),choicesTitle=useId(),resultsTitle=useId();

  const localFile=source?.kind==='upload'?source.file:undefined;
  useEffect(()=>{
    if(!localFile){setFileUrl('');return;}
    const url=URL.createObjectURL(localFile);
    setFileUrl(url);
    return ()=>URL.revokeObjectURL(url);
  },[localFile]);
  useEffect(()=>()=>{sourceAttempt.current++;},[]);

  const assets=useMemo(()=>state.assets.filter(asset=>!asset.deletedAt),[state.assets]);
  const currentAsset=assets.find(asset=>asset.id===state.draft.sourceId);
  const sourceAsset=source&&source.kind!=='upload'?assets.find(asset=>asset.id===source.id):undefined;
  const recipes=useMemo(()=>state.templates.filter(template=>template.kind==='reverse'&&!template.deletedAt)
    .sort((left,right)=>left.sortOrder-right.sortOrder),[state.templates]);
  const recipe=recipes.find(template=>template.id===recipeId);
  const variables=includeOverallPrompt&&recipe?variableDefaults(recipe,recipeChoices[recipe.id]??
    (recipe.id===state.prefs.quick.reverseTemplateId?state.prefs.quick.variables:{})):undefined;
  const sourcePreview=source?.kind==='upload'?{id:source.id,name:source.file.name}:
    sourceAsset?{id:sourceAsset.id,name:sourceAsset.name}:undefined;
  const categories=CATEGORY_GROUPS.flatMap(group=>group.items.filter(item=>selected.includes(item.id)).map(item=>item.id));
  const activeOverrides:Record<string,OutputMode>={};
  const activeBranches:Record<string,string[]>={};
  if(advanced)for(const id of categories){
    const mode=overrides[id];
    if(mode&&!isStructuralCategory(id))activeOverrides[id]=mode;
    if((isStructuralCategory(id)||(mode??globalMode)!=='text')&&Object.hasOwn(imageRecipeIds,id))
      activeBranches[id]=selectedImageRecipeIds(id,imageRecipeIds);
  }
  const branchOptions={recipePack:categoryRecipePack,imageRecipeIds:activeBranches} as const;
  const input:PreviewInput={source:sourcePreview,categories,globalMode,overrides:activeOverrides,includeOverallPrompt,includeElementBreakdown,
    recipe:includeOverallPrompt&&recipe?{id:recipe.id,version:recipe.version,name:recipe.name}:undefined};
  const {recipe:structureRecipe,issue:structureIssue}=findStructureRecipe(state.templates);
  const categoryOutput=categories.length>0||includeOverallPrompt||includeElementBreakdown;
  const effectiveMode=(id:string)=>isStructuralCategory(id)?'image':(advanced?overrides[id]:undefined)??globalMode;
  const planned:PlannedTask[]=[];
  const missingBranches:string[]=[];
  for(const id of categories){
    const category=categoryLabels.get(id)??id;
    const mode=effectiveMode(id);
    if(mode!=='text'){
      const ids=selectedImageRecipeIds(id,activeBranches);
      if(!ids.length)missingBranches.push(category);
      for(const branch of imageRecipesFor(id)){
        if(ids.includes(branch.id))planned.push({id:branch.id,category,name:branch.name,track:'image'});
      }
    }
    if(mode!=='image'){
      const text=categoryRecipes.find(branch=>branch.category===id&&branch.output==='text');
      if(text)planned.push({id:text.id,category,name:text.name,track:'text'});
    }
  }
  if(includeElementBreakdown)planned.push({id:'decompose',category:'元素拆解',name:'拆解提示词',track:'image'});
  if(includeOverallPrompt)planned.push({id:'overall',category:'整体提示词反推',name:recipe?.name??'请选择反推配方',track:'text'});
  if(includeStructure)planned.push({id:'structure',category:'画面结构分析',name:structureRecipe?.name??'画面结构分析配方不可用',track:'text'});
  const picture=source?.kind==='upload'?source:sourceAsset;
  const naturalRatio=picture?recipeImageRatio('source',picture.width,picture.height,true):undefined;
  const photoCount=planned.filter(task=>task.track==='image').length;
  const selectionIssue=missingBranches.length?'请选择图片分支：'+missingBranches.join('、'):
    includeOverallPrompt&&!recipe?'请选择整体反推配方。':includeStructure&&!structureRecipe?(structureIssue??'固定反推配方不可用'):'';
  const outputBusy=uploadPending||fileSaving||starting;
  const outputBlocked=selectionIssue||(!sourcePreview?'请先选择来源图。':!planned.length?'请先勾选输出项目。':'');
  const recentStructure=state.jobs.filter(job=>job.snapshot?.structureAnalysis&&job.snapshot.sourceId===sourceAsset?.id)
    .sort((left,right)=>right.createdAt-left.createdAt)[0];
  const structureJob=structureJobId?state.jobs.find(job=>job.id===structureJobId):recentStructure;
  const visibleStructureId=structureJobId??structureJob?.id;
  const signature=JSON.stringify([input,variables,models,branchOptions,includeStructure,includeStructure?structureRecipe?.version:undefined]);

  const invalidate=useCallback(()=>{
    const previous=intent.current;
    intent.current=undefined;
    if(previous)void categoryRequest({op:'invalidate-preview',intentId:previous}).catch(()=>{});
  },[]);
  useLayoutEffect(()=>{
    invalidate();
    return ()=>{const id=intent.current;intent.current=undefined;if(id)void categoryRequest({op:'invalidate-preview',intentId:id}).catch(()=>{});};
  },[signature,invalidate]);

  async function output(){
    if(submitting.current||outputBusy||outputBlocked)return;
    if(includeStructure&&!structureRecipe){setStartError(structureIssue??'固定反推配方不可用');return;}
    if(categoryOutput){
      const checks=categoryReversePreview(input);
      if(checks.issues.length){setStartError(checks.issues.join(' '));return;}
    }
    submitting.current=true;
    setStarting(true);setStartError('');
    const id=newPreviewIntent();
    intent.current=id;
    let persistedSource=sourceAsset?.id;
    let categoryStarted=false;
    try{
      if(!persistedSource&&localFile)persistedSource=await upload(localFile,localFile.name,false);
      if(!persistedSource||intent.current!==id)return;
      if(categoryOutput){
        for(const previous of pendingOperations(persistedSource)){
          setRightView('results');
          if(!isDispatchOperation(previous))throw Error('这张来源还有待核对的操作，请先核对任务结果。');
          const existing=await reconcileDispatch(persistedSource,previous);
          if(intent.current!==id)return;
          if(existing.state==='committed'){
            clearPending(previous);
            setSubmittedBatch(existing.batch);
            setStructureJobId(undefined);
            setStartError('已恢复上一次提交，请在任务结果查看进度。');
            return;
          }
          if(existing.state!=='not-committed')throw Error(existing.state==='dispatching'
            ?'上一次提交仍在处理，请稍候再核对。':'无法核对该来源的原提交，请查看任务结果。');
          clearPending(previous);
        }
        const preview=await previewRequest(persistedSource,input,variables,id,models,branchOptions);
        if(intent.current!==id)return;
        if(!preview.canDispatch)throw Error(preview.issues.join(' ')||'所选模型当前不可派发');
        const batch=await runOperation<Batch>(persistedSource,{op:'start',previewId:preview.previewId,previewDigest:preview.previewDigest});
        categoryStarted=true;
        setSubmittedBatch(batch);
        setStructureJobId(undefined);
        setRightView('results');
      }
      if(intent.current!==id)return;
      if(includeStructure&&structureRecipe){
        const {id:jobId}=await rpc<{id:string}>(structureAnalysisStart,{request:{
          sourceId:persistedSource,recipeId:structureRecipe.id,version:structureRecipe.version,textModel:models.text,
        }});
        setStructureJobId(jobId);
        if(!categoryStarted)setSubmittedBatch(undefined);
        setRightView('results');
        onAssetsChanged();
      }
      if(localFile){
        setSource({kind:'saved',id:persistedSource});
        onAssetsChanged();
      }
    }catch(error){
      if(intent.current===id){
        const message=error instanceof Error?error.message:'结果待核对，请查询原操作。';
        if(localFile&&persistedSource){setSource({kind:'saved',id:persistedSource});onAssetsChanged();}
        if(persistedSource&&pendingOperations(persistedSource).length)setRightView('results');
        if(categoryStarted)setIncludeStructure(false);
        setStartError(categoryStarted?'分类任务已提交。画面结构分析未能提交：'+message:message);
      }
    }finally{
      submitting.current=false;setStarting(false);setReadVersion(value=>value+1);
    }
  }

  function chooseSource(next:Source){
    sourceAttempt.current++;
    setSource(next);
    setFileIssue('');
    setUploadPending(false);
    setLibrary(undefined);
    invalidate();
    setSubmittedBatch(undefined);
    setStructureJobId(undefined);
    setShowLegacy(false);
    setRightView('plan');
    setStartError('');
  }

  async function chooseFile(file:File){
    const attempt=++sourceAttempt.current;
    invalidate();
    setFileIssue('');
    setUploadPending(true);
    try{
      const image=await createImageBitmap(file);
      const {width,height}=image;
      image.close();
      if(attempt===sourceAttempt.current)chooseSource({kind:'upload',id:crypto.randomUUID(),file,width,height});
    }catch{
      if(attempt===sourceAttempt.current)setFileIssue('无法读取这张图片，请选择有效的 PNG、JPEG 或 WebP。');
    }finally{
      if(attempt===sourceAttempt.current)setUploadPending(false);
    }
  }

  const pasteSource=useEffectEvent((event:ClipboardEvent)=>{
    const root=panel.current;
    if(!root?.isConnected||event.defaultPrevented||library||submitting.current||savingFile.current)return;
    const owner=root.closest('dialog'),active=root.ownerDocument.activeElement?.closest('dialog');
    if(active&&active!==owner||owner&&!owner.open)return;
    const data=event.clipboardData;
    const files=Array.from(data?.files??[]).filter(file=>file.type.startsWith('image/'));
    if(!files.length)for(const item of data?.items??[]){
      if(item.kind==='file'&&item.type.startsWith('image/')){
        const file=item.getAsFile();
        if(file)files.push(file);
      }
    }
    if(!files.length)return;
    event.preventDefault();
    if(files.length>1){setFileIssue('分类反推每次使用一张图，请只复制一张图片。');return;}
    void chooseFile(files[0]);
  });
  useEffect(()=>{
    const owner=panel.current?.ownerDocument;
    if(!owner)return;
    const onPaste=(event:ClipboardEvent)=>pasteSource(event);
    owner.addEventListener('paste',onPaste);
    return ()=>owner.removeEventListener('paste',onPaste);
  },[]);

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
    setOverrides(values=>{
      const next={...values};
      if(mode===undefined)delete next[id];
      else next[id]=mode;
      return next;
    });
  }

  function toggleImageBranch(category:string,id:string,checked:boolean){
    setImageRecipeIds(previous=>{
      const ids=selectedImageRecipeIds(category,previous);
      if(ids.includes(id)===checked)return previous;
      return {...previous,[category]:checked?[...ids,id]:ids.filter(value=>value!==id)};
    });
  }

  return <div className="category-reverse-panel" ref={panel}>

    <div className="category-reverse-grid">
      <section aria-labelledby={sourceTitle}>
        <h3 id={sourceTitle}>来源</h3>
        <p className="muted">每次选择一张图，也可按 Ctrl+V 粘贴。</p>
        <div className="category-reverse-source-actions">
          <button type="button" className="button" aria-pressed={source?.kind==='current'&&source.id===currentAsset?.id}
            disabled={starting||!currentAsset} onClick={()=>{if(currentAsset)chooseSource({kind:'current',id:currentAsset.id});}}>使用当前样片</button>
          <ImagePicker disabled={starting||uploadPending} onFiles={files=>void chooseFile(files[0])}>选择本地图</ImagePicker>
          <button type="button" className="button" disabled={starting} onClick={()=>setLibrary('all')}>从资产库选择</button>
          <button type="button" className="button" disabled={starting} onClick={()=>setLibrary('recent')}>最近反推</button>
        </div>
        {localFile&&<div>
          <small className="muted">本地图仅在当前面板临时预览。</small>
          <button type="button" className="button small" disabled={starting||fileSaving||uploadPending}
            onClick={()=>void saveLocalSource()}>{fileSaving?'正在保存样片…':'保存为样片并用作本次来源'}</button>
        </div>}
        {fileIssue&&<p role="alert">{fileIssue}</p>}
        {sourcePreview?<figure className="category-reverse-source">
          {localFile?(fileUrl&&<img src={fileUrl} alt={localFile.name}/>):<AssetImage id={sourceAsset?.id} alt={sourcePreview.name}/>}
          <figcaption>
            <span>{sourcePreview.name}</span>
            {picture&&picture.width>0&&picture.height>0&&<small className="muted">
              原图 {picture.width} × {picture.height}{naturalRatio&&' · '+naturalRatio}
            </small>}
          </figcaption>
        </figure>:<p className="muted">{source?'所选来源已不可用。':'尚未选择来源。'}</p>}
      </section>

      <section aria-labelledby={choicesTitle} onChange={()=>{setRightView('plan');setStartError('');}}>
        <h3 id={choicesTitle}>分类与输出</h3>
        <div className="category-reverse-modes">
          <label className="check">
            <input type="checkbox" disabled={starting} checked={includeOverallPrompt} onChange={event=>setIncludeOverallPrompt(event.target.checked)}/>
            整体提示词反推
          </label>
          {onStructure&&<label className="check">
            <input type="checkbox" disabled={starting} checked={includeStructure} onChange={event=>setIncludeStructure(event.target.checked)}/>
            画面结构分析
          </label>}
          <label className="check">
            <input type="checkbox" disabled={starting} checked={includeElementBreakdown}
              onChange={event=>setIncludeElementBreakdown(event.target.checked)}/>
            元素拆解
          </label>
        </div>
        {includeOverallPrompt&&<><label className="field">
          <span className="field-label">整体反推配方</span>
          <select disabled={starting} value={recipe?.id??''} onChange={event=>{setRecipeId(event.target.value);}}>
            <option value="">选择原反推配方</option>
            {recipes.map(template=><option key={template.id} value={template.id}>{template.name} · v{template.version}</option>)}
          </select>
        </label>
          {recipe&&variables&&<VariableFields template={recipe} values={variables} onChange={values=>{
            setRecipeChoices(items=>({...items,[recipe.id]:values}));
          }}/>}
        </>}
        <fieldset disabled={starting}>
          <legend>全局输出方式</legend>
          <div className="category-reverse-modes">{modes.map(mode=><label key={mode} className="check">
            <input type="radio" name={modeGroup} checked={globalMode===mode}
              onChange={()=>{setGlobalMode(mode);}}/>
            {modeLabels[mode]}
          </label>)}</div>
        </fieldset>
        {!alwaysAdvanced&&<label className="check category-reverse-advanced">
          <input type="checkbox" aria-label="高级选项" disabled={starting} checked={advanced} onChange={event=>setAdvanced(event.target.checked)}/>
          高级选项
          {!advanced&&<small>使用各分类首套方案</small>}
        </label>}
        <div className="category-reverse-tree">
          {CATEGORY_GROUPS.map(group=><fieldset key={group.label} className="category-reverse-group"
            data-structural={group.items.every(item=>isStructuralCategory(item.id))||undefined} disabled={starting}>
            <legend>{group.label}{group.label==='结构参考'&&<span className="category-reverse-tip" tabIndex={0} aria-label="仅输出图片">
              <span aria-hidden="true">ⓘ</span><span role="tooltip">仅输出图片</span>
            </span>}</legend>
            <ul>
              {group.items.map(item=>{
                const checked=selected.includes(item.id);
                const expanded=expandedCategory===item.id;
                const structural=isStructuralCategory(item.id);
                const mode=effectiveMode(item.id);
                const ids=selectedImageRecipeIds(item.id,advanced?imageRecipeIds:undefined);
                const branches=imageRecipesFor(item.id);
                const textRecipe=categoryRecipes.find(recipe=>recipe.category===item.id&&recipe.output==='text');
                const branchPanel=treeId+'-'+item.id;
                return <li className="category-reverse-tree-item" key={item.id}>
                  <div className="category-reverse-tree-row" data-selected={checked||undefined}>
                    <button type="button" className="category-reverse-disclosure" aria-controls={branchPanel} aria-expanded={expanded}
                      aria-label={(expanded?'收起':'展开')+item.name+'配方'}
                      onClick={()=>setExpandedCategory(expanded?undefined:item.id)}>{expanded?'▾':'▸'}</button>
                    <label className="check">
                      <input type="checkbox" checked={checked} onChange={event=>{
                        const enabled=event.target.checked;
                        setSelected(values=>enabled?[...new Set([...values,item.id])]:values.filter(id=>id!==item.id));
                      }}/>
                      {item.name}
                    </label>
                    {checked&&!structural&&<small className="muted">{modeLabels[mode]}{mode!=='text'&&' · '+ids.length+' 套'}</small>}
                  </div>
                  <div className="category-reverse-children" id={branchPanel} hidden={!expanded}>
                    {advanced&&!structural&&<label className="category-reverse-inline-mode">
                      <span>输出覆盖</span>
                      <select value={overrides[item.id]??''} onChange={event=>setOverride(item.id,(event.target.value||undefined) as OutputMode|undefined)}>
                        <option value="">继承全局（{modeLabels[globalMode]}）</option>
                        {modes.map(value=><option key={value} value={value}>{modeLabels[value]}</option>)}
                      </select>
                    </label>}
                    {mode!=='image'&&textRecipe&&<div className="category-reverse-branch-line">
                      <span>{textRecipe.name}</span><small className="muted">文字</small>
                    </div>}
                    {mode!=='text'&&branches.filter(branch=>advanced||ids.includes(branch.id)).map(branch=>advanced?
                      <label key={branch.id} className="check category-reverse-branch-line">
                        <input type="checkbox" checked={ids.includes(branch.id)} onChange={event=>toggleImageBranch(item.id,branch.id,event.target.checked)}/>
                        <span>{branch.name}</span>{branch.usage==='analysis_only'&&<small className="muted">仅供分析</small>}
                      </label>:<div key={branch.id} className="category-reverse-branch-line">
                        <span>{branch.name}</span><small className="muted">默认</small>
                      </div>)}
                  </div>
                </li>;
              })}
            </ul>
          </fieldset>)}
        </div>
      </section>

      <section aria-labelledby={resultsTitle}>
        <h3 id={resultsTitle}>任务与结果</h3>
        <div className="category-reverse-view" role="group" aria-label="任务视图">
          <button type="button" className="button small" aria-pressed={rightView==='plan'} onClick={()=>setRightView('plan')}>待执行 {planned.length}</button>
          <button type="button" className="button small" aria-pressed={rightView==='results'} onClick={()=>setRightView('results')}>任务结果</button>
          {onRelations&&<button type="button" className="button small category-reverse-relations" disabled={!sourceAsset||starting}
            onClick={()=>{if(sourceAsset)onRelations(sourceAsset.id);}}>关联素材</button>}
        </div>
        {rightView==='plan'?<>
          {!sourcePreview&&<p className="muted">选定来源后可输出。</p>}
          {planned.length?<ul className="category-reverse-plan" aria-label="待执行任务">
            {planned.map(task=><li key={task.id}>
              <div><strong>{task.category}</strong><span>{task.name}</span></div>
              <small className="muted">{task.track==='image'?'图片':'文字'}</small>
            </li>)}
          </ul>:<p className="muted">勾选要输出的分类或分析项目。</p>}
        </>:<>
          {sourceAsset&&visibleStructureId&&(!submittedBatch||structureJobId)&&<article className="category-reverse-run">
            <p className="category-reverse-attempt-title"><strong>画面结构分析</strong>
              <span>{structureJob?jobStatusNames[structureJob.status]:'已提交'}</span></p>
            {structureJob?.error&&<p>{structureJob.error}</p>}
            {onStructure&&<button type="button" className="button small"
              onClick={()=>onStructure(sourceAsset.id,visibleStructureId)}>查看画面结构分析</button>}
          </article>}
          {sourceAsset&&(!structureJobId||submittedBatch)&&<CategoryReverseRuns prefs={state.prefs}
            key={JSON.stringify([sourceAsset.id,submittedBatch?.batchId])} sourceAssetId={sourceAsset.id} view="all"
            initialBatch={submittedBatch} refreshVersion={readVersion} onDraftChanged={onDraftChanged}/>}
          {!sourceAsset&&<p className="muted">{starting?'正在保存来源…':'请选择来源查看任务结果。'}</p>}
          {!!sourceAsset&&!submittedBatch&&!structureJobId&&<details className="category-reverse-history" open={showLegacy}
            onToggle={event=>setShowLegacy(event.currentTarget.open)}>
            <summary>已有整体反推记录</summary>
            {showLegacy&&<CategoryReverseRuns prefs={state.prefs} sourceAssetId={sourceAsset.id} view="overall"
              refreshVersion={readVersion} onDraftChanged={onDraftChanged}/>}
          </details>}
        </>}
      </section>
    </div>

    <div className="category-reverse-footer">
      <div className="category-reverse-models" onChange={()=>{setRightView('plan');setStartError('');}}>
        <label>文字模型<select aria-label="文字模型" disabled={starting} value={models.text}
          onChange={event=>setModels({...models,text:event.target.value as CategoryModels['text']})}>
          {Object.entries(textModels).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select></label>
        <label>图片模型<select aria-label="图片模型" disabled={starting} value={models.image}
          onChange={event=>setModels({...models,image:event.target.value as CategoryModels['image']})}>
          <option value="codex">Codex 默认图片模型</option>
          {EVOLINK_MODELS.map(model=><option key={model.id} value={model.id}>{model.label}（EvoLink API）</option>)}
        </select></label>
      </div>
      <div className="category-reverse-output">
        <div className="category-reverse-totals">
          <span role="status">共 {planned.length} 项 · 图片 {photoCount} · 文字 {planned.length-photoCount}</span>
          {(models.image!=='codex'||models.text!=='codex')&&<small className="muted">EvoLink 按实际用量结算</small>}
        </div>
        <button type="button" className="primary" disabled={!!outputBlocked||outputBusy}
          title={outputBlocked||undefined} aria-busy={outputBusy||undefined} aria-describedby={outputBlocked||startError?outputFeedbackId:undefined}
          onClick={()=>void output()}>{starting?'正在提交…':uploadPending?'正在读取图片…':fileSaving?'正在保存图片…':'输出'}</button>
      </div>
      {(startError||outputBlocked)&&<p id={outputFeedbackId} className="category-reverse-feedback"
        role={startError||selectionIssue?'alert':undefined}>{startError||outputBlocked}</p>}
    </div>
    {library==='all'&&(renderAssetPicker
      ? renderAssetPicker({activeId:sourceAsset?.id,onSelect:id=>chooseSource({kind:'library',id}),onClose:()=>setLibrary(undefined)})
      : <Modal title="选择分类反推来源" wide onClose={()=>setLibrary(undefined)}>
          <Assets state={state} pick={id=>chooseSource({kind:'library',id})} activeId={sourceAsset?.id}/>
        </Modal>)}
    {library==='recent'&&<Modal title="最近反推" wide onClose={()=>setLibrary(undefined)}>
      <RecentReversePicker assets={assets} activeId={sourceAsset?.id} onSelect={id=>chooseSource({kind:'recent',id})}/>
    </Modal>}
  </div>;
}

function RecentReversePicker({assets,activeId,onSelect}:{assets:AppState['assets'];activeId?:string;onSelect:(id:string)=>void}){
  const [rows,setRows]=useState<RecentReverseSource[]>();
  const [error,setError]=useState('');
  const masonry=useImageMasonry();
  useEffect(()=>{
    let live=true;
    void categoryRequest<RecentReverseSource[]>({op:'recent-sources'}).then(rows=>{
      if(live)setRows(rows);
    },reason=>{if(live)setError(reason instanceof Error?reason.message:'最近反推暂不可读');});
    return ()=>{live=false;};
  },[]);
  if(error)return <p role="alert">{error}</p>;
  if(!rows)return <p role="status">正在读取最近反推…</p>;
  const byId=new Map(assets.map(asset=>[asset.id,asset]));
  const visible=rows.flatMap(row=>{
    const asset=byId.get(row.id);
    return asset?[{asset,usedAt:row.usedAt}]:[];
  });
  if(!visible.length)return <p role="status">暂无可选的反推来源。</p>;
  return <div ref={masonry} className="asset-grid" data-image-masonry>
    {visible.map(({asset,usedAt})=><button key={asset.id} type="button" style={imageRatio(asset)}
      className={'asset-tile cs-library-tile'+(asset.id===activeId?' selected':'')}
      aria-pressed={asset.id===activeId} onClick={()=>onSelect(asset.id)}>
      <span className="image-button"><AssetImage id={asset.id} alt={asset.name}/></span>
      <span className="asset-caption"><strong>{asset.name}</strong><small>{dateLabel(usedAt)}</small></span>
    </button>)}
  </div>;
}
