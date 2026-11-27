import {useRef,useState} from 'react';
import type {Template} from '../../shared/types';
import {Modal} from '../common';

export function RecipeAdoptionReview({current,target,invalid,onCancel,onConfirm}:{
  current?:Pick<Template,'name'|'version'>;
  target:Template;
  invalid?:string;
  onCancel:()=>void;
  onConfirm:()=>Promise<void>;
}) {
  const inFlight=useRef(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function confirm(){
    if(invalid||inFlight.current)return;
    inFlight.current=true;
    setBusy(true);
    setError('');
    try{await onConfirm();}
    catch(reason){setError(reason instanceof Error?reason.message:'方案未能采用。请回到工作台重新核对。');}
    finally{inFlight.current=false;setBusy(false);}
  }

  return <Modal title="确认采用指定方案版本" onClose={()=>{if(!inFlight.current)onCancel();}}>
    <dl className="metadata">
      <dt>当前工作台</dt><dd>{current?current.name+' · v'+current.version:'未选择已存方案'}</dd>
      <dt>本次采用</dt><dd>{target.name} · v{target.version}</dd>
      <dt>方案编号</dt><dd>{target.id}</dd>
    </dl>
    <details><summary>查看此版本原文</summary><pre className="prompt-record">{target.instruction}</pre></details>
    {target.photography&&<p>包含 {target.photography.modules.length} 个摄影模块。当前锁定值以实际工作台采用检查为准。</p>}
    {(invalid||error)&&<p role="alert">{invalid||error}</p>}
    <div className="actions sticky-actions">
      <button type="button" className="button" onClick={onCancel} disabled={busy}>取消采用</button>
      <button type="button" className="primary" disabled={!!invalid||busy} onClick={()=>void confirm()}>
        {busy?'正在采用…':'采用此版本'}
      </button>
    </div>
  </Modal>;
}
