import {useLayoutEffect,useRef,useState} from 'react';
import type {DraftView} from '../shared/draft-target';
import type {ParagraphAction} from '../shared/draft-paragraphs';

type LocalEdit={text:string;before:string;paragraphRevision:number;draftRevision:number;scopeRevision?:number};
export const paragraphBufferKey=(key:string)=>'p06.s2.'+key;
export function acknowledgeParagraph(key:string,id:string,text:string){
 const entry=sessionStorage.getItem(key);if(!entry)return;
 const edits=JSON.parse(entry) as Record<string,LocalEdit>;
 if(edits[id]?.text!==text)return;
 delete edits[id];sessionStorage.setItem(key,JSON.stringify(edits));
}
function EffectiveOutput({view,readOutput}:{view:DraftView;readOutput:()=>Promise<string>}){
 const [text,setText]=useState('');
 const request=useRef(0);
 useLayoutEffect(()=>{
  const invalidate=()=>{++request.current;setText('');};
  invalidate();
  const changed=(message:{portraitStudio?:number;event?:string})=>{
   if(message?.portraitStudio===1&&(message.event==='changed'||message.event==='draft-target-changed'))invalidate();
  };
  const events=globalThis.chrome?.runtime?.onMessage;
  events?.addListener(changed);
  return ()=>{++request.current;events?.removeListener(changed);};
 },[view]);
 async function show(){
  const generation=++request.current;setText('');
  let result:string;
  try{result=await readOutput();}catch(e){result=e instanceof Error?e.message:String(e);}
  if(generation===request.current)setText(result);
 }
 return <><button onClick={()=>void show()}>查看本地有效正文</button><pre aria-label="本地有效正文">{text}</pre></>;
}
export function ParagraphControls({view,prepare,readOutput,storageKey}:{storageKey:string;view:DraftView;prepare:(action:ParagraphAction)=>Promise<void>;readOutput:()=>Promise<string>}){
 const [,render]=useState(0);
 const fields:Record<string,LocalEdit>=JSON.parse(sessionStorage.getItem(storageKey)??'{}');
 const scopeRevision='planRevision' in view.scope?view.scope.planRevision:undefined;
 function update(id:string,value?:LocalEdit){
  if(value)fields[id]=value;else delete fields[id];
  sessionStorage.setItem(storageKey,JSON.stringify(fields));render(i=>i+1);
 }
 const insert=fields.new?.text??'';
 function setInsert(text:string){update('new',{text,before:'',paragraphRevision:0,draftRevision:view.draftRevision,scopeRevision});}
 const [visible,setVisible]=useState(false);
 const doc=view.editor;
 if(!doc)return null;
 return <section aria-label="段落与参与">
  <button aria-expanded={visible} onClick={()=>setVisible(!visible)}>{visible?'收起段落':'查看段落'}</button>
  {visible&&<>
   <p>{doc.clearIntent?'已明确清空':doc.mode==='fullText'?'自由全文 · 已保留结构基线':'按段落顺序参与'} · {doc.participates?'面板正文已参与':'面板正文已排除'}</p>
   <button onClick={()=>void prepare({action:'clear'})}>核对清空整稿</button>
   <button onClick={()=>void prepare({action:'panel',value:!doc.participates})}>{doc.participates?'排除面板正文':'恢复面板参与'}</button>
   {(doc.clearIntent||doc.mode==='fullText')&&<button onClick={()=>void prepare({action:'restoreStructured'})}>核对恢复结构基线</button>}
   {doc.mode==='structured'&&doc.fullText&&<details><summary>查看已保存的自由全文</summary><p>结构基线修订 {doc.fullText.baseRevision}</p><pre>{doc.fullText.text}</pre></details>}
   <label>新增段落正文<textarea value={insert} onChange={e=>setInsert(e.target.value)}/></label>
   <button onClick={()=>void prepare({action:'insert',text:insert})}>核对新增段落</button>
   <button onClick={()=>void prepare({action:'sync'})}>核对当前工作台已采用的镜头与光影</button>
   <button onClick={()=>void prepare({action:'syncProfessional'})}>核对全部已采用的专业配置</button>
   <button onClick={()=>void prepare({action:'syncRecipe'})}>核对已采用的生图配方</button>
   {doc.paragraphs.map((p,index)=>{
    const ref={paragraphId:p.paragraphId,expectedRevision:p.paragraphRevision};
    const retained=fields[p.paragraphId];
    const conflict=!!retained&&(retained.paragraphRevision!==p.paragraphRevision||retained.draftRevision!==view.draftRevision||retained.scopeRevision!==scopeRevision);
    const base={before:p.currentText,paragraphRevision:p.paragraphRevision,draftRevision:view.draftRevision,scopeRevision};
    return <fieldset key={p.paragraphId}><legend>段落 {index+1} · 修订 {p.paragraphRevision}</legend>
     <p>{p.source.kind==='professional'?p.source.contributionKey:p.source.kind==='recipe'?'已采用生图配方':p.source.kind==='reverse'?'原反推结果':p.source.kind==='manual'?'手工新增':'原稿'} · {p.state==='removed'?'已删除':p.state==='detached'?'来源已解除':p.manuallyEdited?'已手改':'已保存'} · {p.participates?'参与':'排除'}{p.locked?' · 锁定自动覆盖':''}</p>
     {p.mapping&&<details><summary>专业字段与共同来源</summary>{p.mapping.reason&&<p>{p.mapping.reason}</p>}{p.mapping.fields.map(f=><p key={JSON.stringify([f.key,f.instanceId])}>{f.key}{f.instanceId?' · '+f.instanceId:''} · {f.value} · {f.contributors.map(c=>c.receiptId?'已采用建议 '+c.receiptId:c.owner).join('、')}{f.decision==='choose'?' · 同级冲突，请在原配置器明确取舍':''}</p>)}</details>}
     <details><summary>采入原文和来源</summary><pre>{p.originalText}</pre>{'objectId' in p.source&&<p>{p.source.objectId} · {p.source.version}{p.source.generation!==undefined?' · 来源代次 '+p.source.generation:''}</p>}</details>
     {p.latestText!==undefined&&p.latestText!==p.currentText&&<p>来源当前正文：{p.latestText}</p>}
     <label>段落正文<textarea value={retained?.text??p.currentText} onChange={e=>update(p.paragraphId,{...(retained??base),text:e.target.value})}/></label>
     {conflict&&<section aria-label="段落版本冲突"><p>编辑起点（段修订 {retained.paragraphRevision}）：{retained.before}</p><p>当前已保存：{p.currentText}</p>
      {p.state!=='removed'&&<button onClick={()=>void prepare({action:'edit',...ref,text:retained.text})}>以当前修订核对保留的段落手稿</button>}
      <button onClick={()=>update(p.paragraphId)}>舍弃本窗段落手稿</button></section>}
     {p.state==='removed'?<button onClick={()=>void prepare({action:'restore',...ref})}>核对恢复段落</button>:<>
      <button disabled={conflict} onClick={()=>void prepare({action:'edit',...ref,text:retained?.text??p.currentText})}>核对手改此段</button>
      <button onClick={()=>void prepare({action:'lock',...ref,value:!p.locked})}>{p.locked?'解除同步锁':'锁定自动覆盖'}</button>
      <button onClick={()=>void prepare({action:'participate',...ref,value:!p.participates})}>{p.participates?'排除此段':'恢复此段参与'}</button>
      <button onClick={()=>void prepare({action:'remove',...ref})}>核对删除此段</button>
      {'objectId' in p.source&&<button onClick={()=>void prepare({action:'restoreAuto',...ref})}>核对恢复来源正文</button>}
     </>}
     {index>0&&<button onClick={()=>{const order=doc.paragraphs.map(x=>x.paragraphId);[order[index-1],order[index]]=[order[index],order[index-1]];void prepare({action:'reorder',order});}}>上移此段</button>}
    </fieldset>;
   })}
   <EffectiveOutput view={view} readOutput={readOutput}/>
  </>}
 </section>;
}
