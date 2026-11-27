import {useRef,useState} from 'react';
import {draftSignature} from '../shared/draft-comparison';
import {applySharedStoryboard,readSharedStoryboard,sharedStoryboard,sharedStoryboardChanges,type SharedStoryboard} from '../shared/storyboard-shared';
import type {StoryboardPlan} from '../shared/storyboard';

type Selection=ReturnType<typeof sharedStoryboardChanges>[number]['key'];

export function StoryboardSharedTools({plan,disabled,onAdopt}:{plan:StoryboardPlan;disabled?:boolean;onAdopt:(next:StoryboardPlan)=>void}){
 const input=useRef<HTMLInputElement>(null);
 const readSequence=useRef(0);
 const [pending,setPending]=useState<{source:SharedStoryboard;expected:string}>();
 const [picked,setPicked]=useState<Selection[]>([]);
 const [message,setMessage]=useState('');
 const expected=draftSignature(plan)??'';
 const stale=!!pending&&pending.expected!==expected;
 const changes=pending?sharedStoryboardChanges(plan,pending.source):[];

 function exportShared(){
  const url=URL.createObjectURL(new Blob([JSON.stringify(sharedStoryboard(plan),null,2)],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='映作共享分镜设定.json';
  link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 }

 async function read(file:File){
  const sequence=++readSequence.current;
  setPending(undefined);
  setPicked([]);
  setMessage('');
  try{
   if(file.size>64000)throw Error('共享设定文件超过大小限制');
   const source=readSharedStoryboard(JSON.parse(await file.text()),plan);
   if(sequence===readSequence.current)setPending({source,expected});
  }catch(error){if(sequence===readSequence.current)setMessage((error as Error).message);}
 }

 function adopt(){
  if(disabled||!pending)return;
  try{
   onAdopt(applySharedStoryboard(plan,pending.source,picked,pending.expected));
   setPending(undefined);
   setPicked([]);
   setMessage('已采用所选共享设定。');
  }catch(error){setMessage((error as Error).message);}
 }

 return <section className="storyboard-shared" aria-label="共享分镜设定">
  <div className="actions">
   <button type="button" className="button small" onClick={exportShared}>导出共享设定</button>
   <button type="button" className="button small" disabled={disabled} onClick={()=>input.current?.click()}>预览共享设定文件</button>
   <input ref={input} aria-label="选择共享设定文件" type="file" accept=".json,application/json" hidden
    onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void read(file);}}/>
  </div>
  {pending&&<fieldset disabled={disabled||stale}>
   <legend>选择拟采用的全组设定</legend>
   {stale?<p role="status">当前分镜已经变化，请重新打开文件预览。</p>:changes.length?
    changes.map(change=><div key={change.key}>
     <label className="check"><input type="checkbox" checked={picked.includes(change.key)} disabled={change.locked}
      onChange={event=>setPicked(event.target.checked?[...picked,change.key]:picked.filter(key=>key!==change.key))}/>
      {change.label}{change.locked?'（已锁定）':''}</label>
     <p>当前：{change.before||'未指定'}</p><p>拟采用：{change.after||'清空'}</p>
    </div>):<p>共享设定没有可对照的变化。</p>}
   <button type="button" className="button small" disabled={!picked.length||stale} onClick={adopt}>采用所选共享设定</button>
  </fieldset>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
