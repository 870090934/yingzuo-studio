import {useEffect, useRef, useState} from 'react';
import type {BodyMode, Inspection, Operation, Outcome, PortraitLookAdapter, Receipt} from './view';

const noPicks:readonly string[]=[];
const scopeKey=(creationKey:string,lookId:string)=>JSON.stringify([creationKey,lookId]);

interface Snapshot {signature:string; view?:Inspection; error?:string;}
export interface OperationNotice {
  operation:Operation;
  lookId:string;
  lookTitle:string;
  creationLabel:string;
  phase:'sending'|'checking'|'unknown'|'done';
  message:string;
  outcome?:Outcome;
}
type NewAction={action:'apply';approval:string}|{action:'undo';receiptId:string};

const unresolved=(notice?:OperationNotice)=>notice!==undefined&&notice.phase!=='done';
const resultError=(error:unknown)=>error instanceof Error?error.message:'暂时读取失败。';

export function usePortraitLook(adapter:PortraitLookAdapter, creationKey:string, lookId:string, mode:BodyMode) {
  const [choiceByScope,setChoiceByScope]=useState<Record<string,readonly string[]>>({});
  const [reads,setReads]=useState<Record<string,Snapshot>>({});
  const [versions,setVersions]=useState<Record<string,number>>({});
  const [notices,setNotices]=useState<Record<string,OperationNotice>>({});
  const currentNotice=useRef(new Map<string,OperationNotice>());

  const scope=scopeKey(creationKey,lookId);
  const chosen=choiceByScope[scope]??noPicks;
  const signature=JSON.stringify([scope,chosen,mode,versions[creationKey]??0]);
  const cached=reads[scope];
  const fresh=cached?.signature===signature;
  const notice=notices[creationKey];
  const pending=unresolved(notice);
  const expired=notice?.outcome?.state==='expired';

  useEffect(()=>{
    if(!lookId)return;
    let current=true;
    async function read(){
      try {
        const view=await adapter.inspect({creationKey,lookId,mode,picked:chosen});
        if(!current)return;
        if(view.creationKey!==creationKey||view.lookId!==lookId)throw new Error('返回的预览不属于当前创作与风格。');
        setReads(all=>({...all,[scope]:{signature,view}}));
      } catch(error) {
        if(current)setReads(all=>({...all,[scope]:{signature,view:all[scope]?.view,error:resultError(error)}}));
      }
    }
    void read();
    return()=>{current=false;};
  },[adapter,creationKey,lookId,chosen,mode,scope,signature]);

  function bump(key:string){
    setVersions(all=>({...all,[key]:(all[key]??0)+1}));
  }
  function publish(next:OperationNotice){
    const key=next.operation.creationKey;
    currentNotice.current.set(key,next);
    setNotices(all=>({...all,[key]:next}));
  }
  function refresh(){
    if(unresolved(currentNotice.current.get(creationKey)))return;
    const previous=currentNotice.current.get(creationKey);
    if(previous?.outcome?.state==='expired'){
      currentNotice.current.delete(creationKey);
      setNotices(all=>{
        const next={...all};
        delete next[creationKey];
        return next;
      });
    }
    bump(creationKey);
  }
  function pick(id:string, checked:boolean){
    if(unresolved(currentNotice.current.get(creationKey)))return;
    setChoiceByScope(all=>{
      const before=all[scope]??noPicks;
      const after=checked?[...new Set([...before,id])]:before.filter(value=>value!==id);
      return {...all,[scope]:after};
    });
  }

  function accept(started:OperationNotice,result:Outcome|null){
    const operation=started.operation;
    const target=operation.creationKey;
    const current=currentNotice.current.get(target);
    if(current?.operation.requestId!==operation.requestId)return;
    const wrongAction=operation.action==='apply'?result?.state==='undone':result?.state==='applied';
    if(!result||result.creationKey!==target||result.requestId!==operation.requestId||result.state==='unknown'||wrongAction){
      publish({...started,phase:'unknown',message:result?.state==='unknown'&&result.creationKey===target&&result.requestId===operation.requestId?
        result.message:'本次操作结果未知。请核对原请求。'});
      return;
    }
    publish({...started,phase:'done',message:result.message,outcome:result});
    if(result.state==='expired')return;
    if(result.state==='applied')setChoiceByScope(all=>({...all,[scopeKey(target,started.lookId)]:noPicks}));
    bump(target);
  }

  // Attach a response to the context in which its operation began.
  async function start(action:NewAction,lookTitle:string,creationLabel:string,originLook:string){
    if(unresolved(currentNotice.current.get(creationKey)))return;
    const operation={...action,creationKey,requestId:crypto.randomUUID()};
    const started:OperationNotice={
      operation,lookId:originLook,lookTitle,creationLabel,phase:'sending',
      message:action.action==='apply'?'正在等待采用回执…':'正在等待撤销回执…'
    };
    publish(started);
    try {
      accept(started,await adapter.dispatch(operation));
    } catch {
      accept(started,null);
    }
  }

  async function check(){
    const previous=currentNotice.current.get(creationKey);
    if(previous?.phase!=='unknown')return;
    const {operation}=previous;
    publish({...previous,phase:'checking',message:'正在核对原操作…'});
    try {
      accept(previous,await adapter.check(operation.creationKey,operation.requestId));
    } catch {
      accept(previous,null);
    }
  }

  const canReview=!!cached?.view?.approval&&fresh&&!cached.error&&!pending&&!expired;
  function apply(view:Inspection,lookTitle:string){
    if(canReview&&cached?.view===view&&view.approval)void start({action:'apply',approval:view.approval},lookTitle,view.context.name,view.lookId);
  }
  function undo(receipt:Receipt){
    if(receipt.creationKey!==creationKey||!receipt.canUndo||!cached?.view||!fresh||cached.error)return;
    void start({action:'undo',receiptId:receipt.id},receipt.lookTitle,cached.view.context.name,lookId);
  }

  return {view:cached?.view,loading:!fresh,error:fresh?cached?.error:undefined,notice,pending,expired,
    chosen,canReview,pick,refresh,apply,undo,check};
}
