import {useEffect,useRef,useState} from 'react';
import type {Operation, Outcome} from '../../shared/portrait-look';
import type {WriteDirectory} from '../../shared/portrait-look-b';
import type {LookNotice} from './PortraitLookOperations';
import {belongsToRequest,forgetRecoveryKey,readRecoveryKeys,rememberRecoveryKey,requestKey,type OriginalRequest} from './operation-requests';
import type {LookWrites} from './write-client';
import {isExpired} from './read-only';

type Intent = {action:'apply';approval:string} | {action:'undo';receiptId:string};
type OperationStatus = LookNotice & OriginalRequest & {mayEndMissing?:boolean};

const awaiting = (item:OperationStatus) => ['submitting','checking','unknown'].includes(item.state);

function recovered(item:OriginalRequest):OperationStatus {
  return {...item,state:'unknown',message:'请核对这次原操作的结果。'};
}

export function useLookOperations({directory, writes, refresh, onCommitted}:{
  directory?:WriteDirectory;
  writes?:LookWrites;
  refresh:()=>void;
  onCommitted?:()=>void;
}) {
  const [stored,setStored]=useState(readRecoveryKeys);
  const [local,setLocal]=useState<Record<string,OperationStatus>>({});
  const active=useRef(new Map<string,OperationStatus>());
  const available=useRef(directory);
  available.current=directory;
  const lastCreation=useRef<string|undefined>(undefined);
  if(directory)lastCreation.current=directory.creationKey;
  const afterApply=useRef(new Map<string,()=>void>());

  useEffect(()=>{
    if(!writes)return;
    const read=()=>setStored(readRecoveryKeys());
    window.addEventListener('storage',read);
    return()=>window.removeEventListener('storage',read);
  },[writes]);

  const merged=new Map<string,OperationStatus>();
  for(const request of [...(directory?.pending??[]),...stored]) merged.set(requestKey(request),recovered(request));
  for(const item of Object.values(local)) merged.set(requestKey(item),item);
  const statuses=[...merged.values()];
  const pending=statuses.some(item=>item.creationKey===directory?.creationKey&&awaiting(item));

  function publish(item:OperationStatus){
    active.current.set(requestKey(item),item);
    setLocal(items=>({...items,[requestKey(item)]:item}));
  }

  function accept(item:OperationStatus, outcome:Outcome|null){
    const current=active.current.get(requestKey(item));
    if(current!==item)return;
    if(!belongsToRequest(item,outcome)){
      publish({...item,state:'unknown',message:'暂时无法确认原操作的结果，请核对原请求。',mayEndMissing:false});
      return;
    }
    if(outcome.state==='unknown'){
      publish({...item,state:'unknown',message:outcome.reason.message,mayEndMissing:outcome.pending===false});
      return;
    }
    forgetRecoveryKey(item);
    const complete=afterApply.current.get(requestKey(item));
    afterApply.current.delete(requestKey(item));
    if(outcome.state==='applied'||outcome.state==='undone'){
      publish({...item,state:outcome.state,receiptId:outcome.receiptId,message:'已取得后台回执。'});
      if(outcome.state==='applied')complete?.();
      if(lastCreation.current===item.creationKey)onCommitted?.();
      refresh();
      return;
    }
    if(outcome.state==='blocked'||outcome.state==='expired'){
      const expired=isExpired(outcome.reason)||outcome.state==='expired';
      const state=outcome.reason.code==='REQUEST_NOT_RECEIVED'?'not-received':expired?'expired':outcome.state;
      publish({...item,state,message:outcome.reason.message,mayEndMissing:false});
      if(expired||outcome.reason.code==='UNDO_SUPERSEDED')refresh();
    }
  }

  async function submit(creationKey:string, intent:Intent, labels:Pick<LookNotice,'creationLabel'|'lookTitle'>, onApplied?:()=>void){
    if(!writes||available.current?.creationKey!==creationKey||pending||
       [...active.current.values()].some(item=>item.creationKey===creationKey&&awaiting(item)))return;
    const operation:Operation={...intent,creationKey,requestId:crypto.randomUUID()};
    const started:OperationStatus={creationKey,requestId:operation.requestId,action:operation.action,
      ...labels,state:'submitting',message:'正在提交本次确认。'};
    rememberRecoveryKey(started);
    if(onApplied)afterApply.current.set(requestKey(started),onApplied);
    publish(started);
    let outcome:Outcome|null=null;
    try { outcome=await writes.dispatch(operation); }
    catch { /* A lost reply is checked with the same request key. */ }
    accept(started,outcome);
  }

  async function check(item:OperationStatus, settleMissing=false){
    if(!writes||!available.current||item.state!=='unknown')return;
    const existing=active.current.get(requestKey(item));
    if(existing&&existing.state!=='unknown')return;
    if(settleMissing&&(!available.current.features.settleMissing||!existing?.mayEndMissing))return;
    const started:OperationStatus={...item,state:'checking',message:settleMissing?'正在确认原请求。':'正在读取后台记录。'};
    publish(started);
    let outcome:Outcome|null=null;
    try { outcome=await writes.check(item.creationKey,item.requestId,settleMissing||undefined); }
    catch { /* The original operation remains eligible for another read. */ }
    accept(started,outcome);
  }

  return {statuses,pending,submit,check};
}
