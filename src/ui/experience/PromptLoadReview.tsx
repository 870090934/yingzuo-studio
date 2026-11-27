import {useId,useRef,useState} from 'react';
import {dateLabel} from '../api';

export type PromptLoadMode='append'|'replace';
export interface PromptLoadSource {
  jobId:string;
  sourceId?:string;
  sourceName?:string;
  updatedAt:number;
  text:string;
}
export interface CurrentPrompt {
  sourceId?:string;
  text:string;
  manuallyEdited?:boolean;
}

export function PromptLoadReview({source,current,onConfirm,onCancel}:{
  source:PromptLoadSource;
  current:CurrentPrompt;
  onConfirm:(mode:PromptLoadMode)=>Promise<void>;
  onCancel:()=>void;
}) {
  const name=useId();
  const submitting=useRef(false);
  const [mode,setMode]=useState<PromptLoadMode>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const differentSource=source.sourceId!==current.sourceId;
  const appendAllowed=!differentSource&&!!current.text;

  async function confirm(){
    if(!mode||submitting.current||!source.text.trim()||mode==='append'&&!appendAllowed)return;
    submitting.current=true;
    setBusy(true);
    setError('');
    try{await onConfirm(mode);}
    catch(reason){setError(reason instanceof Error?reason.message:'未能载入正文。请重新核对原任务与当前草稿。');}
    finally{submitting.current=false;setBusy(false);}
  }

  return <section aria-label="核对反推正文差异">
    <p>反推任务 {source.jobId} · {source.sourceName??'样片名称未记录'} · {dateLabel(source.updatedAt)}</p>
    <div className="form-grid prompt-load-diff">
      <section><h3>{current.manuallyEdited?'当前正文 · 含手改':'当前正文'}</h3>
        <pre className="prompt-record">{current.text||'当前正文为空。'}</pre>
      </section>
      <section><h3>原反推正文</h3>
        <pre className="prompt-record">{source.text}</pre>
      </section>
    </div>
    {differentSource&&<p role="status">采用时将切换到该反推任务的样片，并解除现有样片的加工绑定。</p>}
    <fieldset disabled={busy}>
      <legend>本次如何载入</legend>
      {appendAllowed&&<label className="check"><input name={name} type="radio" checked={mode==='append'}
        onChange={()=>setMode('append')}/>保留当前各段，在末尾追加反推正文</label>}
      <label className="check"><input name={name} type="radio" checked={mode==='replace'}
        onChange={()=>setMode('replace')}/>{current.text?'用反推正文替换整份草稿正文':'载入反推正文'}</label>
    </fieldset>
    {error&&<p className="requirements-error" role="alert">{error}</p>}
    <div className="actions sticky-actions">
      <button type="button" className="button" disabled={busy} onClick={onCancel}>取消</button>
      <button type="button" className="primary" disabled={busy||!mode||!source.text.trim()}
        onClick={()=>void confirm()}>{busy?'正在保存…':'确认载入正文'}</button>
    </div>
  </section>;
}
