import {useEffect,useRef,useState} from 'react';
import {MAX_EXTENSION_BYTES,parseExtensionPackage,resolveExtensionComposition,reviewExtensionChoice,
 type ExtensionContext,type ExtensionPackage,type ExtensionReview} from '../shared/content-extension-review';
import type {Template} from '../shared/types';
import {extensionVersion} from './api';
import {Field} from './common';

const noTemplates:readonly Template[]=[];
const sourceText={user:'用户声明',organization:'机构声明',builtin:'内置来源声明'};
const rowStatus={changed:'待载入',unchanged:'相同',locked:'沿用当前锁值','outside-scope':'本次范围外'};
function cellText(cell:ExtensionReview['rows'][number]['before']){
 return [cell.options.join('、'),cell.text].filter(Boolean).join(' · ')||'未指定';
}
export function ContentExtensionReview({context,templates=noTemplates,onSave,onClose}:{
 context:ExtensionContext;templates?:readonly Template[];
 onSave:(review:ExtensionReview)=>Promise<number>;onClose:()=>void
}){
 const [pack,setPack]=useState<ExtensionPackage>();
 const [chosen,setChosen]=useState('');
 const [review,setReview]=useState<ExtensionReview>();
 const [resolved,setResolved]=useState<string>();
 const [error,setError]=useState('');
 const [result,setResult]=useState('');
 const [reading,setReading]=useState(false);
 const [saving,setSaving]=useState(false);
 const title=useRef<HTMLHeadingElement>(null);
 const generation=useRef(0);
 const confirm=useRef(false);

 useEffect(()=>{
  title.current?.focus();
  return ()=>{generation.current++;};
 },[]);
 async function openFile(file:File){
  const token=++generation.current;
  setPack(undefined);setReview(undefined);setChosen('');setResolved(undefined);setResult('');setError('');setReading(true);
  try{
   if(!file.size||file.size>MAX_EXTENSION_BYTES)throw Error('内容包须为 256 KiB 以内的非空文件');
   const parsed=parseExtensionPackage(new Uint8Array(await file.arrayBuffer()),extensionVersion());
   if(token===generation.current)setPack(parsed);
  }catch(e){if(token===generation.current)setError((e as Error).message);}
  finally{if(token===generation.current)setReading(false);}
 }
 async function previewEntry(entryId:string){
  if(!pack)return;
  const token=++generation.current;
  setChosen(entryId);setReview(undefined);setResolved(undefined);setResult('');setError('');setReading(true);
  const entry=pack.entries.find(item=>item.entryId===entryId);
  try{
   if(entry?.kind==='owner-preset'){
    const draft=await reviewExtensionChoice(pack,entryId,context);
    if(token===generation.current)setReview(draft);
   }else if(entry?.kind==='composition-ref'){
    const name=await resolveExtensionComposition(entry,templates);
    if(token===generation.current)setResolved(name??'');
   }
  }catch(e){if(token===generation.current)setError((e as Error).message);}
  finally{if(token===generation.current)setReading(false);}
 }
 async function save(){
  if(!review||confirm.current)return;
  confirm.current=true;
  setSaving(true);setError('');
  try{
   const version=await onSave(review);
   setResult('已读回配置器 v'+version+'。可返回配置器继续使用原应用入口。');
   setReview(undefined);
  }catch(e){
   setReview(undefined);
   setError((e as Error).message);
  }finally{
   confirm.current=false;setSaving(false);
  }
 }

 const entry=pack?.entries.find(item=>item.entryId===chosen);
 return <section className="extension-review" aria-labelledby="extension-review-heading">
  <button className="text-button" type="button" onClick={onClose} disabled={saving}>返回配置器</button>
  <h3 tabIndex={-1} ref={title} id="extension-review-heading">检查内容包</h3>
  <p className="muted">当前配置器 · {context.library.name}。只有明确载入才保存。</p>
  <Field label="选择内容包 JSON"><input aria-label="选择内容包 JSON" type="file" accept=".json,application/json" disabled={saving||reading}
   onChange={event=>{const files=event.currentTarget.files;const file=files?.[0];event.currentTarget.value='';if(file)void openFile(file);}}/></Field>
  {pack&&<>
   <div className="extension-review-metadata">
    <strong>{pack.title}</strong>
    <p>{pack.packageId} · {pack.packageVersion}</p>
    <p>{sourceText[pack.origin.sourceKind]} · {pack.origin.issuerId}</p>
    <p>许可说明：{pack.origin.licenseNote??'未提供'}</p>
    {!!pack.dependencies.length&&<p className="requirements-note">依赖尚未在本机核验。只能查看本包。</p>}
   </div>
   <Field label="内容包条目">
    <select aria-label="内容包条目" value={chosen} disabled={saving||reading} onChange={event=>void previewEntry(event.target.value)}>
     <option value="" disabled>请选择条目</option>
     {pack.entries.map(item=><option key={item.entryId} value={item.entryId}>{item.title}{item.kind==='owner-preset'?' · '+item.definition.ownerId:''}</option>)}
    </select>
   </Field>
   {chosen&&<button className="text-button" type="button" disabled={reading||saving} onClick={()=>void previewEntry(chosen)}>重新预检条目</button>}
   {entry?.kind==='reference-note'&&<p className="extension-review-note">{entry.text}</p>}
   {entry?.kind==='composition-ref'&&resolved!==undefined&&<p role="status" className="requirements-note">
    {resolved?'当前精确方案：'+resolved+'。可返回原方案库核对。':'当前没有匹配的方案修订或摘要。'}
   </p>}
  </>}
  {reading&&<p role="status" className="muted">正在读取或核对条目…</p>}
  {error&&<p role="alert" className="requirements-error">{error}</p>}
  {result&&<p role="status" className="requirements-note">{result}</p>}
  {review&&<>
   <dl className="extension-review-differences">{review.rows.map(row=><div key={row.id}>
    <dt>{row.label} · {rowStatus[row.status as keyof typeof rowStatus]}</dt>
    <dd>当前 {cellText(row.before)} → 候选 {cellText(row.candidate)} → 实际 {cellText(row.after)}</dd>
   </div>)}</dl>
   {review.warnings.map(text=><p key={text} className="requirements-note">{text}</p>)}
   <Field label="完整正文"><textarea readOnly rows={6} value={review.full}/></Field>
   <Field label="精简正文"><textarea readOnly rows={4} value={review.short}/></Field>
   <button className="primary" type="button" disabled={saving||!review.canSave} onClick={()=>void save()}>
    {saving?'正在载入…':'确认载入到当前配置器'}
   </button>
  </>}
 </section>;
}
