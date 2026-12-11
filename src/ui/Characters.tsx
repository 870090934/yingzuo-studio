import {useLayoutEffect,useRef,useState} from 'react';
import type {AppState,CharacterCard} from '../shared/types';
import {AssetImage,ImageButton,Empty,Field,Icon,ImagePicker,splitList} from './common';
import {dateLabel,exportZip,rpc,upload} from './api';
import {FaceDesigner} from './FaceDesigner';
import {BodyViewReview} from './BodyViewReview';
import {CharacterMaterials} from './CharacterMaterials';
import {canOpenLocalAssetWorkbench} from './localAssetWorkbench';
import {isClassifiedAsset} from '../shared/category-reverse-actions';
import {CHARACTER_RECIPE} from '../shared/defaults';
import {draftSignature} from '../shared/draft-comparison';
import {identitySnapshot} from '../shared/domain';
import {selectedWorkbenchCardIds} from '../shared/workbench-reference';

export interface CharactersProps {
 state:AppState;
 notify:(text:string,error?:boolean)=>void;
 onClose:()=>void;
 initialView?:'browse'|'production';
 initialCardId?:string;
 /** The workbench owns the current-draft selection when hosted on the dedicated page. */
 onPickForWorkbench?:(cardId:string)=>void|Promise<void>;
 onUseForWorkbench?:(cardId:string)=>void|Promise<void>;
 onApplySelection?:(ids:string[],expectedIds:string[])=>Promise<void>;
}
function selectedReferences(card:Partial<CharacterCard>):string[]{
 if(card.referenceAssetIds!==undefined)return [...card.referenceAssetIds];
 const version=card.versions?.find(item=>item.id===card.activeVersionId&&item.confirmed);
 return version?[version.assetId]:card.mainSourceId?[card.mainSourceId]:[];
}
function editableCharacter(card:Partial<CharacterCard>){
 return {name:card.name,description:card.description,tags:card.tags,sourceIds:card.sourceIds,
  mainSourceId:card.mainSourceId,referenceAssetIds:selectedReferences(card)};
}

export function Characters({state,notify,onClose,onPickForWorkbench,onUseForWorkbench,onApplySelection,initialView='browse',initialCardId}:CharactersProps){
 const initialCard=state.cards.find(card=>card.id===initialCardId);
 const [edit,setEdit]=useState<Partial<CharacterCard>|undefined>(()=>initialCard&&!initialCard.deletedAt?structuredClone(initialCard):undefined);const [busy,setBusy]=useState(false);const [trash,setTrash]=useState(!!initialCard?.deletedAt);const [preview,setPreview]=useState<{cardId:string;versionId:string;assetId:string;cardUpdatedAt:number}>();
 const [bodyReview,setBodyReview]=useState(false);
 const [production,setProduction]=useState(initialView==='production');
 const [query,setQuery]=useState('');
 const [selection,setSelection]=useState<{ids:string[];expectedIds:string[]}>();
 const bodyReviewButton=useRef<HTMLButtonElement>(null);
 const [designer,setDesigner]=useState(false);
 const [pickedOrigin,setPickedOrigin]=useState<string>();
 const grid=useRef<HTMLDivElement>(null),editor=useRef<HTMLDivElement>(null),previewBack=useRef<HTMLButtonElement>(null);
 const gridOpener=useRef('[data-character-new]');
 const versionOpener=useRef<string|undefined>(undefined);
 const nextFocus=useRef<'grid'|'editor'|'preview'|'version'|'body'|undefined>(undefined);
 useLayoutEffect(()=>{
  if(!nextFocus.current)return;
  const cardBack=editor.current?.querySelector<HTMLElement>('[data-character-back]');
  const anchors={
   grid:grid.current?.querySelector<HTMLElement>(gridOpener.current)??grid.current?.querySelector<HTMLElement>('[data-character-new]'),
   editor:cardBack,
   preview:previewBack.current,
   version:versionOpener.current?editor.current?.querySelector<HTMLElement>(`[data-character-version="${CSS.escape(versionOpener.current)}"]`)??cardBack:cardBack,
   body:bodyReviewButton.current??cardBack
  };
  anchors[nextFocus.current]?.focus({preventScroll:true});
  nextFocus.current=undefined;
 });
 function showProduction(){
  setProduction(true);
  setTrash(false);
  gridOpener.current='[data-character-production-back]';
  nextFocus.current='grid';
 }
 function leaveProduction(){
  if(initialView==='production'){onClose();return;}
  gridOpener.current='[data-character-production]';
  nextFocus.current='grid';
  setProduction(false);
 }
 function openCard(card:Partial<CharacterCard>,opener:string){
  gridOpener.current=opener;
  nextFocus.current='editor';
  setEdit(structuredClone(card));
 }
 function closeEditor(){
  nextFocus.current='grid';
  setPickedOrigin(undefined);
  setEdit(undefined);
 }
 function closeVersion(){
  nextFocus.current='version';
  setPreview(undefined);
 }
 const perform=async(fn:()=>Promise<unknown>,message?:string)=>{setBusy(true);try{await fn();if(message)notify(message);}catch(error){notify((error as Error).message,true);}finally{setBusy(false);}};
 async function useForCreation(cardId:string){
  const useCard=onUseForWorkbench??onPickForWorkbench;
  if(useCard)await useCard(cardId);
  else{
   await rpc('prefs.save',{prefs:{quick:{characterId:cardId}}});
   onClose();
  }
 }
 async function save(action:'save'|'generate'|'use'='save'){
  if(!edit||busy)return;
  await perform(async()=>{
   const using=action==='use';
   const stored=state.cards.find(card=>card.id===edit.id&&!card.deletedAt);
   if(using&&edit.id&&!stored)throw Error('这张人物卡已不可用');
   if(using&&!selectedReferences(edit).length)throw Error('请先选择至少一张参与创作的人物参考图');
   const unchanged=using&&stored&&draftSignature(editableCharacter(stored))===draftSignature(editableCharacter(edit));
   const card=unchanged?stored:await rpc<CharacterCard>('card.save',{card:edit,
    ...(pickedOrigin?{faceDesignAssetId:pickedOrigin}:{}),
    ...(using&&edit.id?{expectedUpdatedAt:edit.updatedAt}:{})});
   setPickedOrigin(undefined);
   setEdit(card);
   if(using){
    identitySnapshot(card);
    await useForCreation(card.id);
    notify('已将 '+card.name+' 用于创作');
   }else if(action==='generate'){
    await rpc('job.create',{request:{kind:'character',characterId:card.id,forceNew:true}});
    notify('三视图任务已加入队列，完成后在人物卡中预览确认');
   }else notify('人物卡已保存');
  });
 }
 function toggleReference(assetId:string){if(!edit)return;const selected=selectedReferences(edit);if(!selected.includes(assetId)&&selected.length>=5){notify('人物参考最多选择 5 张，创作时还需为样片与修改附件留出额度',true);return;}setEdit({...edit,referenceAssetIds:selected.includes(assetId)?selected.filter(id=>id!==assetId):[...selected,assetId]});}
 if(preview){
  const card=state.cards.find(item=>item.id===preview.cardId&&item.deletedAt===undefined);
  const version=card?.versions.find(item=>item.id===preview.versionId&&item.assetId===preview.assetId);
  const image=version&&state.assets.find(item=>item.id===version.assetId&&item.kind==='portrait'&&item.deletedAt===undefined&&!isClassifiedAsset(item));
  return <div className="version-preview"><button ref={previewBack} className="text-button" onClick={closeVersion}><Icon name="back"/>返回人物卡</button>{image?<AssetImage id={image.id} full className="large-preview" alt="待确认的人物三视图"/>:
  <p role="status">此三视图已不可用，请返回人物卡重新选择。</p>}<p className="muted">请检查：同一人物、正面 / 45° / 90°、白底白衬衫、无文字和配饰。</p><p className="requirements-note">确认并使用后，创作参考只选中这张三视图；原照继续保留。可返回人物卡再点击缩略图调整。</p><div className="actions"><button className="primary" disabled={busy||!image} onClick={()=>void perform(async()=>{const updated=await rpc<CharacterCard>('card.confirm',{id:preview.cardId,versionId:preview.versionId,expected:{assetId:preview.assetId,cardUpdatedAt:preview.cardUpdatedAt}});setEdit(current=>current?.id===preview.cardId?{...current,versions:updated.versions,activeVersionId:updated.activeVersionId,updatedAt:updated.updatedAt,referenceAssetIds:[preview.assetId]}:current);closeVersion();},'已确认，创作参考只使用这张三视图')}><Icon name="check"/>{version?.confirmed?'仅使用这个版本':'确认并仅使用此版本'}</button><button className="button" onClick={()=>void exportZip({type:'card',id:preview.cardId},`${card?.name||'人物卡'}.zip`).catch(error=>notify(error.message,true))}><Icon name="download"/>导出人物卡</button></div></div>;}
 if(edit){
  const saved=state.cards.find(card=>card.id===edit.id);
  if(bodyReview&&saved&&!saved.deletedAt)return <BodyViewReview key={saved.id} card={saved} assets={state.assets}
   onClose={()=>{nextFocus.current='body';setBodyReview(false);}}/>;
  const versions=(saved?.versions??edit.versions??[]).map(version=>edit.versions?.some(local=>local.id===version.id&&local.confirmed)?{...version,confirmed:true}:version);const selected=selectedReferences({...edit,versions});
  return <div className="card-editor" ref={editor}><button className="text-button" data-character-back onClick={closeEditor}><Icon name="back"/>{production?'返回人物卡制作':'全部人物卡'}</button>
   <div className="form-grid"><Field label="人物名称"><input value={edit.name||''} onChange={event=>setEdit({...edit,name:event.target.value})} placeholder="例如：小羽 / 品牌模特" maxLength={80}/></Field><Field label="标签"><input value={(edit.tags||[]).join('，')} onChange={event=>setEdit({...edit,tags:splitList(event.target.value)})} placeholder="用逗号分隔"/></Field></div>
   <Field label="人物特征（辅助描述）" hint="照片是身份依据，文字用于补充稳定特征。"><textarea rows={2} value={edit.description||''} onChange={event=>setEdit({...edit,description:event.target.value})} placeholder="发型、稳定的面部特征等"/></Field>
   <div className="character-reference-guide"><strong>点击图片，选择参与创作的人物参考</strong><p>粉框表示参与创作，再次点击即可取消。原照和已确认三视图都可独立选择；X 只用于移除素材。</p><span aria-live="polite">已选择 {selected.length} 张参与创作</span><small>点击“用于创作”可保存所选参考并直接进入工作台。</small></div>
   <div className="section-heading"><h3>人物原照 <span className="muted">{edit.sourceIds?.length||0} / 5</span></h3><ImagePicker multiple disabled={busy||!!pickedOrigin} onFiles={files=>void perform(async()=>{const count=(edit.sourceIds?.length||0)+files.length;if(count>5)throw new Error('每个人物最多5张原照');const ids=[];for(const file of files)ids.push(await upload(file,file.name,false));setEdit({...edit,sourceIds:[...new Set([...(edit.sourceIds||[]),...ids])],mainSourceId:edit.mainSourceId||ids[0]});})}>添加原照</ImagePicker></div>
   <p className="requirements-note">“主原照”用于制作人物三视图；是否参与本次创作看粉框选择。{pickedOrigin?' 首次保存使用你选中的一张候选作品。':''}</p>
   {edit.faceDesign&&<details><summary>原照的作品与面部设计记录</summary><p className="muted">作品记录 {edit.faceDesign.creationId}</p><pre className="face-preview">{edit.faceDesign.parameters.map(b=>b.name+'\n'+b.text).join('\n\n')||'这张作品没有独立专业参数记录。'}</pre></details>}
   <div className="source-grid">{edit.sourceIds?.map((id,index)=><div key={id} className={`source-tile ${selected.includes(id)?'selected':''}`}><ImageButton className="image-button character-reference-toggle" aria-label={`参与创作：原照 ${index+1}`} aria-pressed={selected.includes(id)} disabled={busy} onClick={()=>toggleReference(id)}><AssetImage id={id} alt={`人物原照 ${index+1}`}/>{selected.includes(id)&&<span className="reference-selection-mark"><Icon name="check" size={14}/>参与创作</span>}</ImageButton><div className="source-caption"><button className="text-button" disabled={busy} onClick={()=>setEdit({...edit,mainSourceId:id})}>{edit.mainSourceId===id?'✓ 主原照':'设为主原照'}</button><button className="icon-button" aria-label={`移除原照 ${index+1}`} disabled={busy} title="移除这张原照；取消参与创作请点击图片" onClick={()=>{const ids=edit.sourceIds!.filter(item=>item!==id);if(id===pickedOrigin)setPickedOrigin(undefined);setEdit({...edit,sourceIds:ids,mainSourceId:edit.mainSourceId===id?ids[0]:edit.mainSourceId,referenceAssetIds:selected.filter(item=>item!==id)});}}><Icon name="close" size={14}/></button></div></div>)}</div>
   {saved&&<><div className="section-heading"><h3>三视图版本</h3><span className="muted">确认后可点击图片开关</span></div><div className="versions">{versions.map((version,index)=><div className={`version-card ${selected.includes(version.assetId)?'selected':''}`} key={version.id}><ImageButton className="image-button character-reference-toggle" aria-label={`参与创作：三视图 ${index+1}`} aria-pressed={selected.includes(version.assetId)} disabled={busy||!version.confirmed} title={version.confirmed?'点击切换是否参与创作':'请先预览确认此版本'} onClick={()=>toggleReference(version.assetId)}><AssetImage id={version.assetId} alt={`人物三视图 ${index+1}`}/>{selected.includes(version.assetId)&&<span className="reference-selection-mark"><Icon name="check" size={14}/>参与创作</span>}</ImageButton><div className="version-card-caption"><span>{dateLabel(version.createdAt)} · {version.confirmed?'已确认':'待确认'}</span><button className="text-button" aria-label={`预览三视图 ${index+1}`} disabled={busy} data-character-version={version.id} onClick={()=>{versionOpener.current=version.id;nextFocus.current='preview';setPreview({cardId:saved.id,versionId:version.id,assetId:version.assetId,cardUpdatedAt:saved.updatedAt});}}>{version.confirmed?'预览':'预览并确认'}</button></div></div>)}{!versions.length&&<p className="muted">生成完成后会出现在这里，源照片始终保留。</p>}</div></>}
   {saved&&!saved.deletedAt&&<div className="section-heading"><button ref={bodyReviewButton} type="button" className="button small" disabled={busy}
    onClick={()=>setBodyReview(true)}>全身参考预审</button><span className="muted">正面、侧面、背面 · 本窗口临时查看</span></div>}
   {saved&&!saved.deletedAt&&canOpenLocalAssetWorkbench()&&<CharacterMaterials key={saved.id} card={saved} assets={state.assets}/>}
   {!selected.length&&<p className="requirements-error" role="alert">尚未选中创作参考。可以保存，但创作前请至少选中一张原照或已确认三视图。</p>}
   <div className="recipe-note"><Icon name="person"/><div><strong>标准人物卡 · 横向三视图</strong><p>{CHARACTER_RECIPE.split('横向三联图')[0]}</p></div></div><div className="actions"><button className="button" disabled={busy} onClick={()=>void save()}>保存人物卡</button><button className="primary" disabled={busy||!edit.sourceIds?.length} onClick={()=>void save('generate')}><Icon name="spark"/>保存并制作三视图</button>
   <button className="primary" type="button" disabled={busy||!edit.name?.trim()||!selected.length} onClick={()=>void save('use')}><Icon name="check"/>用于创作</button></div>
  </div>;
 }
 if(designer)return <FaceDesigner state={state} notify={notify} onClose={()=>{nextFocus.current='grid';setDesigner(false);}} onUse={id=>{
  setPickedOrigin(id);setDesigner(false);openCard({name:'',description:'',tags:[],sourceIds:[id],mainSourceId:id,referenceAssetIds:[id]},'[data-character-design]');
 }} />;
 const current=state.cards.filter(card=>!!card.deletedAt===trash);
 const terms=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
 const cards=current.filter(card=>terms.every(term=>[card.name,card.id,...card.tags].some(value=>value.toLocaleLowerCase().includes(term))));
 const savedIds=selectedWorkbenchCardIds(state);
 const selectedIds=selection?.ids??savedIds.filter(id=>state.cards.some(card=>card.id===id&&!card.deletedAt));
 function toggleCard(id:string,checked:boolean){
  setSelection(previous=>{
   const ids=previous?.ids??selectedIds;
   return {expectedIds:previous?.expectedIds??savedIds,ids:checked?[...ids.filter(item=>item!==id),id]:ids.filter(item=>item!==id)};
  });
 }
 if(production)return <section ref={grid} className="g1-character-production" aria-label="人物卡制作">
  <button type="button" className="text-button" data-character-production-back onClick={leaveProduction}>
   <Icon name="back"/>{initialView==='production'?'返回工作台':'全部人物卡'}
  </button>
  <h3>人物卡制作</h3>
  <p className="muted">选一张人物卡，查看原照、候选与确认版本。</p>
  <div className="g1-character-chooser">{current.filter(card=>!card.deletedAt).map(card=><button type="button" key={card.id}
   data-character-production-card={card.id} className="button"
   onClick={()=>openCard(card,`[data-character-production-card="${CSS.escape(card.id)}"]`)}>{card.name}</button>)}</div>
  <div className="actions">
   <button type="button" className="primary small" disabled={busy} data-character-new
    onClick={()=>openCard({name:'',description:'',tags:[],sourceIds:[],mainSourceId:''},'[data-character-new]')}>
    <Icon name="plus"/>新建人物卡
   </button>
   <button type="button" className="button small" data-character-design onClick={()=>{gridOpener.current='[data-character-design]';setDesigner(true);}}>
    <Icon name="spark"/>设计新面孔
   </button>
  </div>
 </section>;
 return <div ref={grid}><div className="toolbar"><div className="segmented"><button className={!trash?'active':''} onClick={()=>setTrash(false)}>人物卡</button><button className={trash?'active':''} onClick={()=>setTrash(true)}>回收站</button></div><div className="actions">{!trash&&onPickForWorkbench&&<button type="button" className="button small" data-character-production onClick={showProduction}>人物卡制作</button>}
 {!trash&&<button className="button small" data-character-design onClick={()=>{gridOpener.current='[data-character-design]';setDesigner(true);}}><Icon name="spark"/>设计新面孔</button>}<button className="primary small" data-character-new onClick={()=>{openCard({name:'',description:'',tags:[],sourceIds:[],mainSourceId:''},'[data-character-new]');setTrash(false);}}><Icon name="plus"/>新建人物卡</button></div></div>{(onPickForWorkbench||onApplySelection)&&<div className="search-input g1-character-search"><Icon name="search"/>
 <input type="search" aria-label="搜索人物卡" placeholder="搜索人物名称、编号或标签" value={query} onChange={event=>setQuery(event.target.value)}/>
 </div>}
 {!trash&&onApplySelection&&<div className="character-selection-bar actions">
  <span role="status">已选 {selectedIds.length} 张人物卡</span>
  <button type="button" className="primary small" disabled={!selection||busy}
   onClick={()=>{if(selection)void perform(async()=>{
    await onApplySelection(selection.ids,selection.expectedIds);
    setSelection(undefined);
   });}}>{selectedIds.length?'应用所选人物卡':'清空本次人物卡'}</button>
 </div>}
 <div className="characters-grid">{cards.map(card=>{
  const references=selectedReferences(card),selectedIndex=selectedIds.indexOf(card.id);
  return <article className="character-tile" key={card.id}>
   <ImageButton className="image-button" data-character-photo={card.id} onClick={()=>openCard(card,`[data-character-photo="${CSS.escape(card.id)}"]`)}>
    <AssetImage id={references[0]||card.mainSourceId} alt={card.name}/>
   </ImageButton>
   <div className="character-copy">
    <h3>{!trash&&onApplySelection?<label className="check">
     <input type="checkbox" aria-label={'选用人物卡：'+card.name} checked={selectedIndex>=0}
      disabled={busy||(!references.length&&selectedIndex<0)} onChange={event=>toggleCard(card.id,event.target.checked)}/>
     {card.name}
    </label>:card.name}
     {!trash&&selectedIndex>=0&&<span className="tag pink">{selectedIndex===0?'主人物':'同框人物'}</span>}
    </h3>
    <p className="muted">{card.sourceIds.length}张原照 · {card.versions.length}个三视图版本<br/>已选择 {references.length} 张参与创作</p>
    <div className="actions">{trash?<button className="button small" onClick={()=>void perform(()=>rpc('card.trash',{id:card.id,restore:true}),'已恢复人物卡')}>恢复</button>:<>
     <button className="button small" data-character-edit={card.id} onClick={()=>openCard(card,`[data-character-edit="${CSS.escape(card.id)}"]`)}>编辑 / 版本</button>
     <button className="primary small" disabled={busy||!!selection} onClick={()=>void perform(()=>useForCreation(card.id),'已选择人物卡')}>用于创作</button>
     <button className="icon-button" title="导出人物卡" onClick={()=>void perform(()=>exportZip({type:'card',id:card.id},`${card.name}.zip`))}><Icon name="download"/></button>
     <button className="icon-button" title="移入回收站" onClick={()=>void perform(()=>rpc('card.trash',{id:card.id}),'人物卡已移入回收站')}><Icon name="trash"/></button>
    </>}</div>
   </div>
  </article>;
 })}</div>{!cards.length&&<Empty icon="person" title={current.length?'未找到匹配的人物卡':trash?'人物卡回收站为空':'暂无人物卡'}>
 {current.length?undefined:!trash?'上传 1–5 张同一人物的照片。':undefined}
 </Empty>}</div>;
}
