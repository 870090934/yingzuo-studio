import {useMemo,type ReactNode} from 'react';
import type {AppState,GenerationInputs,PreparationKind} from '../shared/types';
import {AssetImage,Icon,ImageButton} from './common';
import {useImagePreview} from './ImagePreview';
import {identitySnapshot} from '../shared/domain';
import {preparationReferences} from './preparationReferences';
import {dateLabel} from './api';

type Props={characterSelect?:ReactNode;state:AppState;value:GenerationInputs;onChange:(patch:Partial<GenerationInputs>)=>void;onSource:()=>void;onReference:(kind:'decompose'|'white'|'sketch')=>void;onCharacters:()=>void;onRemoveSource:()=>void;onCategoryReverse:()=>void;disabled?:boolean;unifiedHistory?:boolean};
export function GenerationReferences({characterSelect,state,value,onChange,onSource,onReference,onCharacters,onRemoveSource,onCategoryReverse,disabled=false,unifiedHistory=false}:Props){
 const references=useMemo(()=>unifiedHistory?[]:preparationReferences(state),[state.assets,state.creations,state.jobs,unifiedHistory]);
 const preview=useImagePreview();const card=state.cards.find(c=>c.id===state.prefs.quick.characterId&&!c.deletedAt);let identityId:string|undefined;try{if(card)identityId=identitySnapshot(card).referenceIds[0];}catch{/* Card editor reports missing references. */}
 const slots=[{key:'source' as const,label:'样片参考',id:state.draft.sourceId,choose:onSource},{key:'decompose' as const,label:'拆解参考',id:value.decomposeId,choose:()=>onReference('decompose')},{key:'white' as const,label:'白模参考',id:value.whiteId,choose:()=>onReference('white')},{key:'sketch' as const,label:'线稿参考',id:value.sketchId,choose:()=>onReference('sketch')},{key:'identity' as const,label:'人物卡',id:identityId,choose:onCharacters}];
 return <><div className="generation-references" aria-label="参与生成的图片">{slots.map(slot=>{
  const derived=slot.key==='decompose'||slot.key==='white'||slot.key==='sketch';const kind=slot.key as PreparationKind;
  const jobs=derived?state.jobs.filter(j=>j.kind===kind&&j.snapshot.sourceId===state.draft.sourceId).sort((a,b)=>b.createdAt-a.createdAt):[];
  const completed=derived?references.filter(item=>item.kind===kind):[];
  const choices=completed.map(item=>({id:item.asset.id,name:`${item.asset.name} · ${dateLabel(item.asset.createdAt)}`,sourceId:item.sourceId}));
  if(derived&&slot.id&&!choices.some(item=>item.id===slot.id))choices.unshift({id:slot.id,name:state.assets.find(asset=>asset.id===slot.id)?.name||'图片已不可用',sourceId:undefined});
  const current=choices.filter(item=>!!state.draft.sourceId&&item.sourceId===state.draft.sourceId),history=choices.filter(item=>!current.includes(item));
  const options=(items:typeof choices)=>items.map(item=><option key={item.id} value={item.id}>{item.name}</option>);
  const active=jobs.find(j=>['queued','loading','generating','interrupted'].includes(j.status));
  return <div className={`generation-reference slot-${slot.key} ${value[slot.key]?'selected':''}`} key={slot.key}>
   {slot.key==='identity'?<button type="button" className="generation-reference-preview" aria-label="预览人物卡" title={slot.id?'点击放大；下方单独勾选是否使用':'点击选择人物卡'} onClick={event=>slot.id?preview?.({id:slot.id,alt:slot.label,opener:event.currentTarget}):slot.choose()}><AssetImage id={slot.id} alt={slot.label}/>{!slot.id&&<Icon name="person" size={20}/>}</button>:<ImageButton className="generation-reference-preview" aria-label={`添加${slot.label}`} title="点击添加或更换 · 支持上传、拖入和粘贴 · 双击放大" disabled={disabled} onClick={slot.choose}><AssetImage id={slot.id} alt={slot.label}/>{!slot.id&&<Icon name="plus" size={20}/>}</ImageButton>}
   {slot.key!=='identity'&&slot.id&&<button type="button" className="slot-preview" aria-label={`预览${slot.label}`} title="放大参考图" onClick={event=>preview?.({id:slot.id!,alt:slot.label,opener:event.currentTarget})}><Icon name="external" size={11}/></button>}
   <label><input type="checkbox" aria-label={`使用${slot.label}`} checked={value[slot.key] === true} disabled={disabled||derived&&!value[slot.key]&&!state.assets.some(asset=>asset.id===slot.id&&!asset.deletedAt)} onChange={e=>onChange({[slot.key]:e.target.checked})}/>{slot.label}</label>
   {slot.key==='identity'&&characterSelect?characterSelect:derived&&unifiedHistory?<><button type="button" className="text-button"
    disabled={disabled} onClick={slot.choose}>{slot.id?'更换 / 添加':'选择参考图'}</button>
    {active&&<small role="status">{active.status==='interrupted'?'待核对':'制作中…'}</small>}</>:derived?<><select aria-label={`选择${slot.label}`} value={slot.id??''} disabled={disabled} onChange={e=>{const id=e.target.value;if(slot.key==='decompose'||slot.key==='white'){
    const extras=slot.key==='white'?'extraWhiteIds':'extraDecomposeIds';onChange({[`${slot.key}Id`]:id||undefined,[extras]:id?(value[extras]??[]).filter(v=>v!==id):[]});
   }else onChange({sketchId:id||undefined});}}><option value="">{active?active.status==='interrupted'?'待核对':'制作中…':choices.length?'选择参考图':'尚未添加'}</option>{current.length>0&&<optgroup label="当前样片">{options(current)}</optgroup>}{history.length>0&&<optgroup label="历史结果">{options(history)}</optgroup>}</select><button type="button" className="text-button" disabled={disabled} onClick={slot.choose}>{slot.id?(slot.key==='sketch'?'更换 / 粘贴':'追加 / 粘贴'):'添加 / 粘贴'}</button></>:<button type="button" className="text-button" disabled={disabled} onClick={slot.choose}>{slot.key==='identity'?card?.name||'选择人物':`追加 / 粘贴${slot.id?' · '+(1+(value.extraSourceIds?.length??0))+' 张':''}`}</button>}
   {slot.key==='source'&&slot.id&&<button type="button" className="slot-remove" aria-label="移除本次样片" title="移除本次样片" disabled={disabled} onClick={onRemoveSource}>×</button>}
  </div>;
 })}</div>
 <div className="actions"><button type="button" className="button small" aria-haspopup="dialog" disabled={disabled} onClick={onCategoryReverse}>分类反推</button></div>
 {state.draft.sourceId&&<small className="sample-role-hint">反推、拆解、白模与线稿使用第 1 张主样片。勾选样片参考后，成片使用整组样片。</small>}
 {!!value.extraSourceIds?.length&&<div className="additional-sources" aria-label="附加样片">{value.extraSourceIds.map((id,i)=><div key={id}><button type="button" title="放大样片" onClick={event=>preview?.({id,alt:'附加样片',opener:event.currentTarget})}><AssetImage id={id} alt={'样片 '+(i+2)}/></button><small>样片 {i+2}</small><button type="button" disabled={disabled} aria-label={'移除样片 '+(i+2)} onClick={()=>onChange({extraSourceIds:value.extraSourceIds?.filter(item=>item!==id)})}>×</button></div>)}</div>}
 {(['decompose','white'] as const).map(kind=>{
  const main=kind==='white'?'whiteId':'decomposeId',extras=kind==='white'?'extraWhiteIds':'extraDecomposeIds';
  const ids=[...new Set([...(value[main]?[value[main]!]:[]),...value[extras]??[]])];
  if(!ids.length)return null;
  return <details className="multi-reference-list" key={kind}><summary>{kind==='white'?'白模':'拆解'}参考 · {ids.length} 张</summary>
  <div className="additional-sources">{ids.map((id,i)=><div key={id}><button type="button" title="查看参考图" onClick={e=>preview?.({id,alt:kind==='white'?'白模':'拆解',opener:e.currentTarget})}><AssetImage id={id}/></button><small>{i+1}</small>
  <button type="button" disabled={disabled} aria-label={'移除'+(kind==='white'?'白模':'拆解')+'参考 '+(i+1)} onClick={()=>{const [first,...rest]=ids.filter(v=>v!==id);onChange({[main]:first,[extras]:rest,[kind]:!!first&&value[kind]});}}>×</button></div>)}</div></details>;
 })}
 <details className="multi-reference-list"><summary>同框人物卡 · {value.identity&&card?1+(value.additionalCardIds??[]).filter(id=>id!==card.id).length:0} 人</summary>
 {card?<><p>主角为「{card.name}」，勾选其他人物即可同框。</p>{state.cards.filter(c=>!c.deletedAt&&c.id!==card.id).map(extra=><label className="check" key={extra.id}><input type="checkbox" aria-label={'同框人物：'+extra.name} disabled={disabled} checked={!!value.additionalCardIds?.includes(extra.id)} onChange={e=>{const ids=value.additionalCardIds??[];onChange({identity:true,additionalCardIds:e.target.checked?[...ids,extra.id]:ids.filter(id=>id!==extra.id)});}}/>{extra.name}</label>)}</>:<button className="text-button" onClick={onCharacters}>选择主人物卡</button>}
 </details></>;
}
