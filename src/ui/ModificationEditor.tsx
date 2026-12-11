import {useRef,useState} from 'react';
import type {AppState,Mode,ModificationReference} from '../shared/types';
import {MAX_VISUAL_INPUTS} from '../shared/types';
import {upload} from './api';
import {AssetImage,Icon,Modal} from './common';
import {ReferencePicker} from './ReferencePicker';
import {modificationReferenceLibrary} from '../shared/preparation';
import {createPortal} from 'react-dom';

type Props={modifications:string;references:ModificationReference[];onChange:(value:string)=>void;onReferencesChange:(value:ModificationReference[])=>void;baseReferenceIds:string[];mode:Mode;disabled?:boolean;onUploadingChange?:(value:boolean)=>void;localEdit?:boolean;candidate?:boolean;library?:AppState;defaultLibraryOpen?:boolean};
export const visualInputCount=(baseReferenceIds:string[],references:ModificationReference[])=>baseReferenceIds.filter(Boolean).length+references.filter(item=>item.assetId).length;
export function modificationError(modifications:string,references:ModificationReference[],baseReferenceIds:string[]):string{
 if(modifications.length>8000)return '修改要求最多 8000 字。';
  if(new Set(references.map(item=>item.assetId)).size!==references.length)return '同一张修改参考图请勿重复添加。';
 const empty=references.findIndex(item=>!item.instruction.trim());
 if(empty!==-1)return `请填写修改参考图 ${empty+1} 的用途，再开始生成。`;
 if(references.some(item=>item.instruction.length>1000))return '每张修改参考图的用途最多 1000 字。';
  if(visualInputCount(baseReferenceIds,references)>MAX_VISUAL_INPUTS)return `总视觉输入最多 ${MAX_VISUAL_INPUTS} 张，请移除修改参考图，或调整画面与人物参考。`;
 return '';
}

export function ModificationEditor({modifications,references,onChange,onReferencesChange,baseReferenceIds,mode,disabled=false,onUploadingChange,localEdit=false,candidate=false,library,defaultLibraryOpen=false}:Props){
 const [uploading,setUploading]=useState(false);const [error,setError]=useState('');const fileInput=useRef<HTMLInputElement>(null);
 const [libraryOpen,setLibraryOpen]=useState(defaultLibraryOpen);
 const libraryButton=useRef<HTMLButtonElement>(null);
 function closeLibrary(){
  setLibraryOpen(false);
  requestAnimationFrame(()=>libraryButton.current?.focus({preventScroll:true}));
 }
 const uploadingRef=useRef(false);const referencesRef=useRef(references);referencesRef.current=references;
  const used=visualInputCount(baseReferenceIds,references);const remaining=Math.max(0,MAX_VISUAL_INPUTS-used);const locked=disabled||uploading;
 async function addFiles(files:File[]){
  if(disabled||uploadingRef.current)return;setError('');
   if(files.length>remaining){setError(`总视觉输入最多 ${MAX_VISUAL_INPUTS} 张，目前还能添加 ${remaining} 张修改参考图。`);return;}
  if(files.some(file=>!['image/png','image/jpeg','image/webp'].includes(file.type))){setError('请选择 PNG、JPG 或 WebP 图片。');return;}
  uploadingRef.current=true;setUploading(true);onUploadingChange?.(true);
  try{for(const file of files){const assetId=await upload(file,file.name,false,candidate?undefined:modificationReferenceLibrary);const next=[...referencesRef.current,{assetId,instruction:''}];referencesRef.current=next;onReferencesChange(next);}}
  catch(reason){setError((reason as Error).message);}
  finally{uploadingRef.current=false;setUploading(false);onUploadingChange?.(false);}
 }
 const validation=modificationError(modifications,references,baseReferenceIds);
 function applyLibrarySelection(ids:string[]){
  const previous=referencesRef.current;
  if(baseReferenceIds.length+ids.length>MAX_VISUAL_INPUTS)throw Error('已达到本次视觉输入上限');
  const next=ids.map(assetId=>previous.find(asset=>asset.assetId===assetId)??{assetId,instruction:''});
  referencesRef.current=next;
  onReferencesChange(next);
 }
 return <section className="modification-editor" aria-label={candidate?'候选文字与参考图片':'希望修改与参考图片'} onDragOver={event=>{event.preventDefault();event.stopPropagation();}} onDrop={event=>{event.preventDefault();event.stopPropagation();const files=Array.from(event.dataTransfer.files);if(files.length)void addFiles(files);}} onPaste={event=>{const files=Array.from(event.clipboardData.files).filter(file=>file.type.startsWith('image/'));if(files.length){event.preventDefault();event.stopPropagation();void addFiles(files);}}}>
  <label className="field"><span className="field-label">{candidate?'候选形象补充':'希望修改'+(localEdit?'（本次）':'')}</span><textarea aria-label={candidate?'候选形象补充':'希望修改'} rows={3} maxLength={8000} disabled={locked} value={modifications} onChange={event=>onChange(event.target.value)} placeholder={candidate?'例如：中性气质的成年舞者，面部光线柔和均匀。':localEdit?'例如：只把头发染成粉红色；保持人物、姿势、手势、服装和背景不变。':'例如：戴黑框眼镜、头发改为粉红色；其余按上方保留。'}/><small>{candidate?'可留空，直接采用所选专业参数。':localEdit?'以当前图片为底图，仅修改指定部分，未指定区域保持当前底图不变。':'修改只覆盖对应细节，其余保留；发色变化不会自动改变发型结构。'}</small></label>
  <div className="modification-toolbar"><div><strong>{candidate?'候选参考图':'修改参考图'}</strong><small>可上传服装、眼镜等细节参考，为每张图填写用途。</small></div><input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden disabled={locked} onChange={event=>{const files=Array.from(event.target.files??[]);event.target.value='';if(files.length)void addFiles(files);}}/><button type="button" className="button small" aria-label="上传修改参考图" disabled={locked||remaining===0} onClick={()=>fileInput.current?.click()}><Icon name="upload" size={14}/>{uploading?'上传中…':'添加图片'}</button></div>
  {library&&<button ref={libraryButton} className="button small" type="button" disabled={locked} onClick={()=>setLibraryOpen(true)}>从资产库勾选修改参考</button>}
  {library&&libraryOpen&&createPortal(<div data-modification-picker>
   <Modal title="从资产库勾选修改参考" wide onClose={closeLibrary}>
    <ReferencePicker state={library} slot="source" immediate
     localSelection={{label:'修改参考',collection:modificationReferenceLibrary,ids:references.map(item=>item.assetId),remaining}}
     onToggle={async id=>{
      const ids=referencesRef.current.map(item=>item.assetId);
      applyLibrarySelection(ids.includes(id)?ids.filter(value=>value!==id):[...ids,id]);
     }}
     onSelect={async ids=>applyLibrarySelection(ids)}/>
    <div className="actions"><button className="primary" type="button" onClick={closeLibrary}>完成</button></div>
   </Modal>
  </div>,document.body)}
   <div className={`visual-budget ${used>MAX_VISUAL_INPUTS?'over-limit':''}`} data-testid="visual-budget" aria-live="polite">视觉输入 {used} / {MAX_VISUAL_INPUTS} 张 · 还可添加 {remaining} 张<span>{candidate?'仅计入本次为候选添加的参考图。':localEdit?'当前底图占 1 张；人物卡不会额外传入局部修改。':mode==='prompt'?'提示词模式不计入样片原图；人物参考按粉框选中的图片计算。':'样片、粉框选中的人物参考与修改参考图共用额度。'}</span></div>
  <div className="modification-references">{references.map((reference,index)=><article className="modification-reference" key={reference.assetId}><div className="modification-thumbnail"><AssetImage id={reference.assetId} alt={`修改参考图 ${index+1}`}/><span>{index+1}</span></div><label className="field"><span className="field-label">这张图用于什么？</span><textarea aria-label={`修改参考图 ${index+1} 用途`} required aria-invalid={!reference.instruction.trim()} disabled={locked} rows={2} maxLength={1000} value={reference.instruction} onChange={event=>onReferencesChange(references.map((item,i)=>i===index?{...item,instruction:event.target.value}:item))} placeholder="例如：仅参考这副黑框眼镜，不改变人物和服装"/></label><button type="button" className="icon-button" aria-label={`移除修改参考图 ${index+1}`} title="移除本次附件（图片仍在资产库）" disabled={locked} onClick={()=>onReferencesChange(references.filter((_,i)=>i!==index))}><Icon name="close" size={15}/></button></article>)}</div>
  {(error||validation)&&<p className="requirements-error" role="alert">{error||validation}</p>}
 </section>;
}
