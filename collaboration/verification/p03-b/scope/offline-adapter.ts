// Copied over the fixture adapter only in a disposable build. The stock extension stays unchanged.
import type {ClassifiedAdapter,ClassifiedReturn} from '../../src/background/category-reverse-adapter';
import {categoryReverseAdapter as ordinary} from './category-reverse-default-adapter';

type Mode='ordinary'|'pending'|'held';
const state={
 next:'ordinary' as Mode,
 events:[] as {op:'execute'|'lookup';attemptId:string;categoryId?:string;track?:string;ordinal?:number}[],
 pending:new Map<string,ClassifiedReturn>(),
 ready:new Set<string>(),
 release:new Map<string,()=>void>(),
};
Object.assign(globalThis,{p03ScopeChannel:state});
export const categoryReverseAdapter:ClassifiedAdapter={
 ...ordinary,
 async execute(call,source,ordinal,attemptId){
  const mode=state.next;state.next='ordinary';
  state.events.push({op:'execute',attemptId,categoryId:call.categoryId,track:call.track,ordinal});
  if(mode==='held')await new Promise<void>(resolve=>state.release.set(attemptId,resolve));
  const result=await ordinary.execute(call,source,ordinal,attemptId);
  if(mode!=='pending')return result;
  state.pending.set(attemptId,result);
  return {state:'pendingCheck',charged:null,error:'本地合成回执待核对'};
 },
 async lookup(attemptId){
  state.events.push({op:'lookup',attemptId});
  return state.ready.has(attemptId)?state.pending.get(attemptId):undefined;
 },
};
