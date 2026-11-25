import {useEffect,useState} from 'react';
import type {LookHistory,WriteDirectory} from '../../shared/portrait-look-b';

export function useLookHistory(directory:WriteDirectory|undefined, read:((creationKey:string)=>Promise<LookHistory>)|undefined){
  const emptyCatalog=directory?.features.history&&directory.looks.length===0?directory:undefined;
  const [snapshot,setSnapshot]=useState<{directory:WriteDirectory;history?:LookHistory;error?:string}>();
  useEffect(()=>{
    if(!emptyCatalog||!read)return;
    const current=emptyCatalog, query=read;
    let active=true;
    async function fetchHistory(){
      try{
        const history=await query(current.creationKey);
        if(history.creationKey!==current.creationKey)throw new Error('回执不属于当前创作，请刷新。');
        if(active)setSnapshot({directory:current,history});
      }catch(error){
        if(active)setSnapshot({directory:current,error:error instanceof Error?error.message:'暂时无法读取历史回执。'});
      }
    }
    void fetchHistory();
    return()=>{active=false;};
  },[emptyCatalog,read]);
  const visible=emptyCatalog&&snapshot?.directory===emptyCatalog?snapshot:undefined;
  return {loading:!!emptyCatalog&&!!read&&!visible,receipts:visible?.history?.receipts,error:visible?.error};
}
