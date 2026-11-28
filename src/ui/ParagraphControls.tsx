import {useState} from 'react';
import type {DraftView} from '../shared/draft-target';
import type {ParagraphAction} from '../shared/draft-paragraphs';

export function ParagraphControls({view,prepare,readOutput}:{view:DraftView;prepare:(action:ParagraphAction)=>Promise<void>;readOutput:()=>Promise<string>}){
 const [insert,setInsert]=useState(''),[fields,setFields]=useState<Record<string,string>>({});
 const [visible,setVisible]=useState(false),[output,setOutput]=useState('');
 const doc=view.editor;
 if(!doc)return null;
 return <section aria-label="段落与参与">
  <button aria-expanded={visible} onClick={()=>setVisible(!visible)}>{visible?'收起段落':'查看段落'}</button>
  {visible&&<>
   <p>{doc.clearIntent?'已明确清空':doc.mode==='fullText'?'自由全文 · 已保留结构基线':'按段落顺序参与'} · {doc.participates?'面板正文已参与':'面板正文已排除'}</p>
   <button onClick={()=>void prepare({action:'clear'})}>核对清空整稿</button>
   <button onClick={()=>void prepare({action:'panel',value:!doc.participates})}>{doc.participates?'排除面板正文':'恢复面板参与'}</button>
   {(doc.clearIntent||doc.mode==='fullText')&&<button onClick={()=>void prepare({action:'restoreStructured'})}>核对恢复结构基线</button>}
   <label>新增段落正文<textarea value={insert} onChange={e=>setInsert(e.target.value)}/></label>
   <button onClick={()=>void prepare({action:'insert',text:insert})}>核对新增段落</button>
   <button onClick={()=>void prepare({action:'sync'})}>核对当前工作台已采用的镜头与光影</button>
   {doc.paragraphs.map((p,index)=>{
    const ref={paragraphId:p.paragraphId,expectedRevision:p.paragraphRevision};
    return <fieldset key={p.paragraphId}><legend>段落 {index+1} · 修订 {p.paragraphRevision}</legend>
     <p>{p.source.kind==='professional'?p.source.contributionKey:p.source.kind==='reverse'?'原反推结果':p.source.kind==='manual'?'手工新增':'原稿'} · {p.state==='removed'?'已删除':p.state==='detached'?'来源已解除':p.manuallyEdited?'已手改':'已保存'} · {p.participates?'参与':'排除'}{p.locked?' · 锁定自动覆盖':''}</p>
     <details><summary>采入原文和来源</summary><pre>{p.originalText}</pre>{'objectId' in p.source&&<p>{p.source.objectId} · {p.source.version}</p>}</details>
     {p.latestText!==undefined&&p.latestText!==p.currentText&&<p>来源当前正文：{p.latestText}</p>}
     <label>段落正文<textarea value={fields[p.paragraphId]??p.currentText} onChange={e=>setFields({...fields,[p.paragraphId]:e.target.value})}/></label>
     {p.state==='removed'?<button onClick={()=>void prepare({action:'restore',...ref})}>核对恢复段落</button>:<>
      <button onClick={()=>void prepare({action:'edit',...ref,text:fields[p.paragraphId]??p.currentText})}>核对手改此段</button>
      <button onClick={()=>void prepare({action:'lock',...ref,value:!p.locked})}>{p.locked?'解除同步锁':'锁定自动覆盖'}</button>
      <button onClick={()=>void prepare({action:'participate',...ref,value:!p.participates})}>{p.participates?'排除此段':'恢复此段参与'}</button>
      <button onClick={()=>void prepare({action:'remove',...ref})}>核对删除此段</button>
      {'objectId' in p.source&&<button onClick={()=>void prepare({action:'restoreAuto',...ref})}>核对恢复来源正文</button>}
     </>}
     {index>0&&<button onClick={()=>{const order=doc.paragraphs.map(x=>x.paragraphId);[order[index-1],order[index]]=[order[index],order[index-1]];void prepare({action:'reorder',order});}}>上移此段</button>}
    </fieldset>;
   })}
   <button onClick={async()=>{try{setOutput(await readOutput());}catch(e){setOutput(e instanceof Error?e.message:String(e));}}}>查看本地有效正文</button>
   <pre aria-label="本地有效正文">{output}</pre>
  </>}
 </section>;
}
