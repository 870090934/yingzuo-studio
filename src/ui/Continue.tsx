import {StoryboardEditor} from './Storyboard';
import {draftSignature} from '../shared/draft-comparison';
import type {StoryboardPlan,StoryboardPreview} from '../shared/storyboard';
import {colorInheritance} from '../shared/color/inheritance';
import {useState} from 'react';
import type {AppState,Batch,CreateRequest,Creation,Mode,ModificationReference,PreserveSelection,Template} from '../shared/types';
import {artEditContext,identitySnapshot,renderTemplate,selectReferences,validateTemplate} from '../shared/domain';
import {emptyPreserveSelection,legacyPreserveSelection,normalizePreserveSelection} from '../shared/requirements';
import {AssetImage,Field,Icon,splitList} from './common';
import {rpc} from './api';
import {blankTemplate} from './Templates';
import {CountSelect,RatioSelect,VariableFields,modeLabel,variableDefaults} from './Controls';
import {PreserveEditor,preserveError,preserveOptionsFor} from './PreserveEditor';
import type {FaceEdit} from '../shared/face-morphology';
import {FaceEditEditor} from './FaceEditEditor';
import {ModificationEditor,modificationError} from './ModificationEditor';
import type {ParameterBlock} from '../shared/parameter-blocks';
import {artApprovalKey,artChoices,artNeedsApproval,artTargetLabel} from '../shared/art-style/recipe';
import {ArtStyleEditor} from './ArtStyleEditor';
import {VISUAL_EFFECTS_ID} from '../shared/visual-effects';
import {makeupLibraryId} from '../shared/makeup-styling';
import {VerticalConfigurator} from './VerticalConfigurator';
import type {DraftScope} from '../shared/draft-target';
import type {ShotBudget} from '../shared/prompt-budget';
import {ShootingSheet} from './experience/ShootingSheet';

type Props={state:AppState;creation:Creation;editTargets?:Creation[];modify?:boolean;startSeries?:boolean;notify:(text:string,error?:boolean)=>void;onClose:()=>void;onOpenDraft?:(scope:DraftScope)=>void};
function combinePreserve(inherited:PreserveSelection,template:Template):PreserveSelection{
 const selected=template.preserveFrom??legacyPreserveSelection(template.preserve);
 return normalizePreserveSelection({identity:[...inherited.identity,...selected.identity].filter(label=>!template.change.includes(label)),reference:[...inherited.reference,...selected.reference].filter(label=>!template.change.includes(label))});
}

export function Continue({state,creation,editTargets,modify=false,startSeries=false,notify,onClose,onOpenDraft}:Props){
 const batchEdit=!!editTargets&&editTargets.length>1;
 const templates=state.templates.filter(t=>t.kind==='continue'&&!t.deletedAt).sort((a,b)=>a.sortOrder-b.sortOrder);
 const original=templates.find(t=>t.id===state.prefs.defaultContinueId)||templates[0];
 const custom=():Template=>({...blankTemplate('continue'),name:'我的创作方案',mode:creation.snapshot.mode,ratio:creation.snapshot.ratio,count:creation.snapshot.count,batch:creation.snapshot.batch,identityStrategy:'inherit'});
 const initial:Template=original?{...structuredClone(original),batch:original.batch??'variants'}:custom();
 if(startSeries&&!modify){initial.batch='series';initial.mode='reference';}
 const inherited=normalizePreserveSelection(creation.snapshot.preserveFrom??legacyPreserveSelection(creation.snapshot.preserve));
 const initialPreserve=modify?emptyPreserveSelection():combinePreserve(inherited,initial);
 const [recipe,setRecipe]=useState<Template>(initial);
 const [values,setValues]=useState<Record<string,string>>(variableDefaults(initial));
 const [additional,setAdditional]=useState<{template:Template;variables:Record<string,string>}[]>([]);
 const [storyboard,setStoryboard]=useState<StoryboardPlan>();
 const [editStoryboard,setEditStoryboard]=useState(startSeries&&!modify);
 const [inheritParameters,setInheritParameters]=useState(true);
 const [confirmedEffectSource,setConfirmedEffectSource]=useState<string>();
 const originalEffect=creation.snapshot.inputs?.parameters?.find(block=>block.id===VISUAL_EFFECTS_ID);
 const inheritEffectBinding=inheritParameters&&confirmedEffectSource===creation.id;
 const activeStoryboard=!modify&&recipe.batch==='series'?storyboard:undefined;
 const totalCount=(activeStoryboard?.shots.length??recipe.count)+additional.reduce((sum,item)=>sum+item.template.count,0);
 function toggleAdditional(template:Template,checked:boolean){
  setAdditional(items=>checked?[...items,{template:structuredClone(template),variables:variableDefaults(template)}]:items.filter(item=>item.template.id!==template.id));
 }
 const inheritedColors=colorInheritance(creation.snapshot);
 const [usedColors,setUsedColors]=useState<string[]>([]);
 const colorText=inheritedColors.filter(c=>usedColors.includes(c.name)).map(c=>c.text).join('\n');
 const [extra,setExtra]=useState('');
 const [preserveFrom,setPreserveFrom]=useState<PreserveSelection>(initialPreserve);
 const [preserveOptions,setPreserveOptions]=useState<PreserveSelection>(()=>preserveOptionsFor(initialPreserve));
 const [modifications,setModifications]=useState('');
 const [makeupText,setMakeupText]=useState('');
 const [faceEdit,setFaceEdit]=useState<FaceEdit>();
 const [visualEffect,setVisualEffect]=useState<ParameterBlock>();
 const [visualEffectPanel,setVisualEffectPanel]=useState(false);
 const [editArtStyle,setEditArtStyle]=useState<ParameterBlock>();
 const [artStylePanel,setArtStylePanel]=useState(false);
 const [artApproved,setArtApproved]=useState(false);
 const artContext=artEditContext(creation);
 const artChoice=editArtStyle?.artStyle?.choice;
 const artNeedsConsent=!!artChoice&&artNeedsApproval(artChoice);
 const [makeupPanel,setMakeupPanel]=useState<'closed'|'open'|'hidden'>('closed');
 const [modificationReferences,setModificationReferences]=useState<ModificationReference[]>([]);
 const [uploading,setUploading]=useState(false);
 const [referenceChoice,setReferenceChoice]=useState<'current'|'initial'>('current');
 const [characterId,setCharacterId]=useState(state.prefs.quick.characterId);
 const [busy,setBusy]=useState(false);const [showEditor,setShowEditor]=useState(!original);const [saveName,setSaveName]=useState(initial.name);
 const batch=recipe.batch??'variants';const mode=modify?'reference':recipe.mode;
 const sourceId=modify||referenceChoice==='current'?creation.assetId:creation.snapshot.initialSourceId;
 const selectedCard=state.cards.find(card=>card.id===characterId&&!card.deletedAt);
 let selectedIdentityIds:string[]=[];try{if(selectedCard)selectedIdentityIds=identitySnapshot(selectedCard).referenceIds;}catch{/* Invalid cards are reported when submitting. */}
 const identityIds=modify||recipe.identityStrategy==='none'?[]:recipe.identityStrategy==='inherit'?creation.snapshot.identity?.referenceIds??[]:selectedIdentityIds;
 const baseReferenceIds=selectReferences({mode,sourceId,identityIds,operation:modify?'edit':'create'});
 const editText=[modifications.trim(),makeupText,visualEffect?.text,colorText].filter(Boolean).join('\n');
 const error=(!modify&&preserveError(preserveFrom))||modificationError(modify?[editText,editArtStyle?.text].filter(Boolean).join('\n'):modifications,modificationReferences,baseReferenceIds)||(modify&&artNeedsConsent&&!artApproved?'请确认作品的艺术转译范围':'');
 const effectiveRecipe=():Template=>({...recipe,preserveFrom,preserve:[...new Set([...preserveFrom.identity,...preserveFrom.reference])]});
 function update(patch:Partial<Template>){
  setRecipe(current=>({...current,...patch}));
  if(patch.change)setPreserveFrom(current=>({identity:current.identity.filter(label=>!patch.change!.includes(label)),reference:current.reference.filter(label=>!patch.change!.includes(label))}));
 }
 function choose(id:string){
  setAdditional(items=>items.filter(item=>item.template.id!==id));
  const template=templates.find(item=>item.id===id);const next:Template=template?{...structuredClone(template),batch:template.batch??'variants'}:custom();
  if(startSeries&&batch==='series')Object.assign(next,{batch,mode});
  const nextPreserve=combinePreserve(inherited,next);setRecipe(next);setPreserveFrom(nextPreserve);setPreserveOptions(current=>preserveOptionsFor(nextPreserve,current));setValues(variableDefaults(next));setSaveName(next.name);setShowEditor(!template);
 }
 function requestsForContinuation(shotIds?:readonly string[]):CreateRequest[]{
  const plans=[{template:effectiveRecipe(),variables:values},...(shotIds?[]:additional)];
  return plans.map(({template,variables},index):CreateRequest=>{
   try{
    validateTemplate(template);renderTemplate(template,variables);
    if(template.identityStrategy==='selected'&&!characterId)throw new Error('请选择本次使用的人物卡');
    const keep=index===0?preserveFrom:combinePreserve(inherited,template);
    const selected=template.identityStrategy==='none'?{...keep,identity:[]}:keep;
    return {kind:'generate',operation:'create',parentCreationId:creation.id,templateId:template.id||undefined,templateOverride:template,variables,
     prompt:[extra.trim(),colorText].filter(Boolean).join('\n'),preserveFrom:selected,preserve:[...new Set([...selected.identity,...selected.reference])],
     modifications,modificationReferences,referenceChoice,count:template.count,mode:template.mode,ratio:template.ratio,batch:template.batch??'variants',
     ...(template.identityStrategy==='selected'?{characterId}:{}),
     ...(index===0&&activeStoryboard?{storyboard:activeStoryboard,storyboardShotIds:shotIds?[...shotIds]:undefined,inheritStoryboardParameters:inheritParameters,...(inheritEffectBinding?{inheritSceneEffectBinding:true}:{})}:{})};
   }catch(reason){throw new Error(template.name+'：'+(reason as Error).message);}
  });
 }
 async function previewStoryboard(shotId:string){
  const [preview]=await rpc<StoryboardPreview[]>('storyboard.preview',{request:requestsForContinuation([shotId])[0]});
  return preview;
 }
 function localEditRequest(target=creation):CreateRequest{
  return {kind:'generate',operation:'edit',parentCreationId:target.id,referenceChoice:'current',mode:'reference',prompt:'',
   modifications:editText,modificationReferences,...(faceEdit?{faceEdit}:{}),editArtStyle,
   ...(artChoice&&artApproved?{artStyleApproval:artApprovalKey(artChoice,artEditContext(target))}:{}),
   preserveFrom:emptyPreserveSelection(),preserve:[],count:1,ratio:target.snapshot.ratio,batch:'variants',forceNew:true};
 }
 function verifyLocalEdit(){
  if(!editText&&!editArtStyle&&!faceEdit&&!modificationReferences.length)throw Error('请写下本次想修改的内容，或添加带用途的修改参考图');
 }
 async function submit(shotIds?:readonly string[]){
  if(busy||uploading)return;setBusy(true);try{
   if(error)throw new Error(error);
   if(modify){
    verifyLocalEdit();
    if(editTargets)await rpc('job.editMany',{requests:editTargets.map(localEditRequest)});
    else await rpc('job.create',{request:localEditRequest()});
   }else{
    const requests=requestsForContinuation(shotIds);
    if(requests.length===1)await rpc('job.create',{request:requests[0]});
    else await rpc('job.continueMany',{requests});
   }
   notify(modify?(batchEdit?'已将 '+editTargets!.length+' 张作品的修改任务加入队列':'局部修改任务已加入队列'):shotIds?'已提交 '+shotIds.length+' 镜范围，可查各镜任务':'继续创作已加入队列 · '+(additional.length+1)+' 套方案，'+totalCount+' 张');onClose();
  }catch(reason){notify((reason as Error).message,true);}finally{setBusy(false);}
 }
 async function save(copy:boolean){
  setBusy(true);try{const template={...effectiveRecipe(),batch,name:saveName.trim(),...(copy?{id:'',isDefault:false}:{})};const conflict=preserveError(preserveFrom);if(conflict)throw new Error(conflict);validateTemplate(template);const saved=await rpc<Template>('template.save',{template});setRecipe(saved);setSaveName(saved.name);notify(copy||!recipe.id?'已保存为新模板':'模板已更新，历史作品保留原版本');}catch(reason){notify((reason as Error).message,true);}finally{setBusy(false);}
 }
 const editRequest=modify?localEditRequest():undefined;
 return <>
  {makeupPanel!=='closed'&&<section hidden={makeupPanel!=='open'} aria-label="局部妆造配置">
   <button type="button" className="text-button" onClick={()=>setMakeupPanel('hidden')}>返回局部修改</button>
   <VerticalConfigurator initialId={makeupLibraryId} temporary notify={notify} onApply={block=>{setMakeupText(block.text);setMakeupPanel('hidden');}}/>
  </section>}
  {visualEffectPanel&&<section aria-label="局部视觉特效配置">
   <button type="button" className="text-button" onClick={()=>setVisualEffectPanel(false)}>返回局部修改</button>
   <VerticalConfigurator initialId={VISUAL_EFFECTS_ID} temporary activeBlocks={visualEffect?[visualEffect]:[]} notify={notify} onApply={block=>{setVisualEffect(block);setVisualEffectPanel(false);}}/>
  </section>}
  {artStylePanel&&<section aria-label="作品艺术表现配置">
   <button type="button" className="text-button" onClick={()=>setArtStylePanel(false)}>返回修改这张</button>
   <ArtStyleEditor adoption={editArtStyle?.artStyle} context={artContext}
    onApply={block=>{setEditArtStyle(block);setArtApproved(false);setArtStylePanel(false);}}
    onRemove={editArtStyle?()=>{setEditArtStyle(undefined);setArtApproved(false);setArtStylePanel(false);}:undefined}/>
  </section>}
  {makeupPanel!=='open'&&!visualEffectPanel&&!artStylePanel&&<div className="continue-layout"><aside className="continue-reference"><AssetImage id={sourceId} full className="continue-preview" alt={modify?'本次局部修改底图':'本次创作参考'}/><span className="eyebrow">{modify?'以这张作品为底图':'从这张作品出发'}</span><h3>{state.assets.find(asset=>asset.id===creation.assetId)?.name||'选中的作品'}</h3><p className="muted">{modify?'仅修改本次指定部分，未指定区域保持当前底图不变。人物、姿势、手势和构图延续当前图。':creation.snapshot.identity?`默认继承「${creation.snapshot.identity.name}」及这张作品的人物版本。`:'这张作品未使用人物卡。'}</p>
  {!modify&&<Field label="画面参考"><select value={referenceChoice} disabled={busy||uploading} onChange={event=>setReferenceChoice(event.target.value as 'current'|'initial')}><option value="current">当前作品</option><option value="initial" disabled={!creation.snapshot.initialSourceId}>最初样片{!creation.snapshot.initialSourceId?'（无）':''}</option></select></Field>}
  {!modify&&recipe.mode==='prompt'&&<div className="quiet-note">提示词模式：画面参考不传入生图；参考图保留项来自反推描述，人物参考按下方策略继承。</div>}
  {batchEdit&&<details className="batch-edit-targets" open>
   <summary>本批 {editTargets!.length} 张作品</summary>
   <ul>{editTargets!.map(target=><li key={target.id}>{state.assets.find(asset=>asset.id===target.assetId)?.name??'作品'}</li>)}</ul>
  </details>}
  {modify&&<div className="quiet-note">{batchEdit?'每张作品都以自己的原图为底图，分别执行同一轮修改要求。':'只使用当前底图与本次修改附件。历史人物卡和旧配方不会作为重画要求传入。'}</div>}
 </aside><div className="continue-form">
  {!!inheritedColors.length&&<fieldset><legend>沿用作品色彩</legend>{inheritedColors.map(c=><label key={c.name} title={c.text}><input type="checkbox" checked={usedColors.includes(c.name)} onChange={e=>setUsedColors(e.target.checked?[...usedColors,c.name]:usedColors.filter(v=>v!==c.name))}/>{c.name}</label>)}</fieldset>}
  {modify?<><span className="eyebrow">局部修改</span><h3>这次只调整哪里？</h3><p className="muted">直接编辑当前图片。只写本次变化，例如“只把发色改成粉红色”。</p></>:<>
   <Field label="继续创作方案"><select aria-label="继续创作方案" value={recipe.id} disabled={busy||uploading} onChange={event=>choose(event.target.value)}>{templates.map(template=><option key={template.id} value={template.id}>{template.name}{template.isDefault?' · 默认':''}</option>)}<option value="">自定义本次方案</option></select></Field><p className="muted">{recipe.description||'写下你的创作方向，也可以保存为常用模板。'}</p>
   <VariableFields template={recipe} values={values} onChange={setValues}/><button className="text-button" onClick={()=>setShowEditor(value=>!value)}><Icon name="settings" size={15}/>{showEditor?'收起方案编辑':'临时调整方案'}</button>
   {showEditor&&<div className="recipe-editor"><Field label="创作指令" hint="支持 {{变量名}}；临时调整只用于本次创作。"><textarea rows={4} value={recipe.instruction} disabled={busy} onChange={event=>update({instruction:event.target.value})} placeholder="保留人物与穿搭，将场景改为{{场景}}……"/></Field>
    <Field label="允许变化" hint="这些项目将从下方保留组合中移除。"><input aria-label="允许变化" value={recipe.change.join('，')} disabled={busy} onChange={event=>update({change:splitList(event.target.value)})} placeholder="场景，光线"/></Field>
    <Field label="人物参考策略"><select value={recipe.identityStrategy} disabled={busy||uploading} onChange={event=>update({identityStrategy:event.target.value as Template['identityStrategy']})}><option value="inherit">继承原作品人物和版本</option><option value="selected">选择本次人物</option><option value="none">不使用人物卡</option></select></Field>
    {recipe.identityStrategy==='selected'&&<Field label="本次人物"><select value={characterId} disabled={busy||uploading} onChange={event=>setCharacterId(event.target.value)}><option value="">请选择人物卡</option>{state.cards.filter(card=>!card.deletedAt).map(card=><option key={card.id} value={card.id}>{card.name}</option>)}</select></Field>}
    <div className="save-recipe"><Field label="保存到方案库"><input value={saveName} maxLength={80} onChange={event=>setSaveName(event.target.value)} placeholder="为这个方案起个名字"/></Field><div className="actions">{recipe.id&&<button className="button small" disabled={busy||uploading} onClick={()=>void save(false)}>更新当前模板</button>}<button className="button small" disabled={busy||uploading} onClick={()=>void save(true)}><Icon name="plus" size={14}/>{recipe.id?'另存为新模板':'保存为模板'}</button></div><p className="requirements-note">模板保存两栏保留组合；修改文字与附件只用于本次创作。</p></div>
   </div>}
   <div className="form-grid"><Field label="生图模式"><select value={recipe.mode} disabled={busy||uploading} onChange={event=>update({mode:event.target.value as Mode})}><option value="prompt">{modeLabel('prompt')}</option><option value="reference">{modeLabel('reference')}</option></select></Field><Field label="多图方式"><select value={batch} onChange={event=>update({batch:event.target.value as Batch})}><option value="variants">多个版本</option><option value="series">拍一套 · 不同镜头</option></select></Field></div>
   <div className="form-grid"><Field label="画幅"><RatioSelect value={recipe.ratio} onChange={ratio=>update({ratio})}/></Field><Field label="张数">{activeStoryboard?<span className="storyboard-count">{activeStoryboard.shots.length} 张</span>:<CountSelect value={recipe.count} onChange={count=>update({count})}/>}</Field></div>
   <button className="button small storyboard-launch" disabled={busy||uploading} onClick={()=>{update({batch:'series'});setEditStoryboard(v=>!v);}}>{editStoryboard&&batch==='series'?'收起分镜':activeStoryboard?'编辑分镜 · '+activeStoryboard.shots.length+' 镜':'从这张作品拍一套'}</button>
   {editStoryboard&&batch==='series'&&<>
    <label className="check"><input type="checkbox" checked={inheritParameters} onChange={e=>{
     setInheritParameters(e.target.checked);if(!e.target.checked)setConfirmedEffectSource(undefined);
    }}/>沿用原作已采用的专业参数</label>
    {originalEffect?.effectSceneBinding&&<label className="check"><input type="checkbox" disabled={!inheritParameters||busy||uploading}
     checked={inheritEffectBinding} onChange={e=>setConfirmedEffectSource(e.target.checked?creation.id:undefined)}/>沿用原作场景及特效绑定</label>}
    <StoryboardEditor value={storyboard} onChange={setStoryboard} onPreview={previewStoryboard} onShoot={id=>void submit([id])} onShootSelected={ids=>void submit(ids)}
     assets={state.assets} jobs={state.jobs} disabled={busy||uploading}
     identityName={recipe.identityStrategy==='inherit'?creation.snapshot.identity?.name:recipe.identityStrategy==='selected'?selectedCard?.name:undefined}
     hasAdoptedEffect={inheritParameters&&!!originalEffect&&(!originalEffect.effectSceneBinding||inheritEffectBinding)}
     activeRefs={[...(mode==='reference'?['source'] as const:[]),...(modificationReferences.length?['modification'] as const:[])]}
     contextKey={draftSignature([recipe,values,preserveFrom,extra,colorText,characterId,referenceChoice,inheritParameters,inheritEffectBinding,modifications,modificationReferences])??''}/>
   </>}
   {templates.some(t=>t.id!==recipe.id)&&<fieldset className="continue-extra-plans" disabled={busy||uploading}>
    <legend>同时生成其他方案</legend>
    {templates.filter(t=>t.id!==recipe.id).map(template=>{
     const item=additional.find(entry=>entry.template.id===template.id);
     return <div className="continue-extra-plan" key={template.id}>
      <label className="check"><input type="checkbox" checked={!!item} onChange={e=>toggleAdditional(template,e.target.checked)}/>{template.name}</label>
      {item&&<><Field label={template.name+'张数'}><CountSelect value={item.template.count} onChange={count=>setAdditional(items=>items.map(entry=>entry===item?{...entry,template:{...entry.template,count}}:entry))}/></Field>
       <VariableFields template={item.template} values={item.variables} onChange={variables=>setAdditional(items=>items.map(entry=>entry===item?{...entry,variables}:entry))}/></>}
     </div>;
    })}
    {additional.some(entry=>entry.template.identityStrategy==='selected')&&<Field label="附加方案选用的人物卡"><select value={characterId} onChange={event=>setCharacterId(event.target.value)}><option value="">请选择人物卡</option>{state.cards.filter(card=>!card.deletedAt).map(card=><option key={card.id} value={card.id}>{card.name}</option>)}</select></Field>}
   </fieldset>}
   <Field label="补充本次画面要求（选填）"><textarea rows={3} value={extra} onChange={event=>setExtra(event.target.value)} placeholder="希望更自然的表情，光线再柔和一点……" maxLength={24000}/></Field>
   <PreserveEditor value={preserveFrom} options={preserveOptions} onChange={setPreserveFrom} onOptionsChange={setPreserveOptions} disabled={busy} mode={mode}/>
  </>}
  {!modify&&<p className="requirements-note">上一张作品的效果已作为创作基础。这里只填写本次新变化、添加本次参考图；旧修改要求不会再次执行，也不会覆盖新模板。</p>}
  {modify&&<div className="actions">
   <button className="button small" disabled={busy||uploading} onClick={()=>setMakeupPanel('open')}>选择局部妆造</button>
   <button className="button small" disabled={busy||uploading} onClick={()=>setVisualEffectPanel(true)}>选择局部视觉特效</button>
   <button className="button small" disabled={busy||uploading} onClick={()=>setArtStylePanel(true)}>选择艺术表现</button>
   {editArtStyle&&<details><summary>本次艺术表现正文</summary><pre className="prompt-record">{editArtStyle.text}</pre></details>}
   {artNeedsConsent&&artChoice&&<label><input type="checkbox" checked={artApproved}
    onChange={event=>setArtApproved(event.target.checked)}/>{batchEdit?'确认本批所有作品按此范围转译':'确认本次转译'} {artChoices(artChoice).map(([,layer])=>artTargetLabel(layer.target)).join('、')}，保留身份与原形体</label>}
   {visualEffect&&<><button className="text-button" disabled={busy} onClick={()=>setVisualEffect(undefined)}>移除局部视觉特效</button>
    <details><summary>本次局部特效正文</summary><textarea aria-label="局部特效正文" readOnly rows={4} value={visualEffect.text}/></details></>}
   {makeupText&&<><button className="text-button" disabled={busy} onClick={()=>{setMakeupText('');setMakeupPanel('closed');}}>移除局部妆造</button>
    <details><summary>本次局部妆造正文</summary><textarea aria-label="局部妆造正文" readOnly rows={4} value={makeupText}/></details></>}
  </div>}
  {modify&&<FaceEditEditor value={faceEdit} onChange={setFaceEdit} disabled={busy||uploading}/>}
  <ModificationEditor modifications={modifications} references={modificationReferences} onChange={setModifications} onReferencesChange={setModificationReferences} baseReferenceIds={baseReferenceIds} mode={mode} disabled={busy} onUploadingChange={setUploading} localEdit={modify} library={state}/>
  {editRequest&&location.protocol==='chrome-extension:'&&new URLSearchParams(location.search).get('standalone')==='1'&&<>
   {!editTargets&&onOpenDraft&&<button type="button" className="button small" disabled={busy||uploading} onClick={()=>onOpenDraft({
    kind:'localEdit',creationId:creation.id,baseAssetId:creation.assetId,
   })}>编辑局部修改草稿</button>}
   <details><summary>{batchEdit?'核对首张作品的局部修改拍摄单':'局部修改拍摄单'}</summary>
    <ShootingSheet sectionId="local-edit-shooting-sheet" state={state} request={editRequest} revision={draftSignature(editRequest)??''}
     disabled={busy||uploading} readBudget={async()=>{
      if(error)throw Error(error);
      verifyLocalEdit();
      return rpc<ShotBudget[]>('agent.budget',{request:editRequest});
     }}/>
   </details>
  </>}
  <div className="actions sticky-actions"><button className="primary" aria-label={modify?'生成局部修改版本':'开始继续创作'} disabled={busy||uploading||!!error} onClick={()=>void submit()}><Icon name="spark"/>{uploading?'图片上传中…':busy?'正在提交…':modify?(batchEdit?'生成 '+editTargets!.length+' 张局部修改版本':'生成局部修改版本'):`开始继续创作 · ${additional.length?(additional.length+1)+' 套方案 · ':''}${totalCount} 张`}</button><button className="button" onClick={onClose} disabled={busy||uploading}>返回作品</button></div>
 </div></div>}
 </>;
}
