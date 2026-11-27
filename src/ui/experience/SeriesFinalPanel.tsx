import {useLayoutEffect,useRef,useState} from 'react';
import {
  seriesFinalOperation,type SeriesFinalReceipt,type SeriesFinalRequest,type SeriesFinalReview,
} from '../../shared/series-final';
import type {AssetMeta,Creation} from '../../shared/types';
import {rpc} from '../api';
import {Modal} from '../common';

type PendingSelection={requestId:string;creationVersion:string};

function pendingSelection(key:string):PendingSelection|undefined{
  try{
    const stored=JSON.parse(sessionStorage.getItem(key)??'null') as Partial<PendingSelection>|null;
    if(stored&&typeof stored.requestId==='string'&&typeof stored.creationVersion==='string'){
      return {requestId:stored.requestId,creationVersion:stored.creationVersion};
    }
  }catch{/* The current view can still recover a receipt when browser storage is unavailable. */}
}

function storePendingSelection(key:string,pending:PendingSelection|undefined,requestId:string){
  try{
    if(pending)sessionStorage.setItem(key,JSON.stringify(pending));
    else if(pendingSelection(key)?.requestId===requestId)sessionStorage.removeItem(key);
  }catch{/* Do not use extension storage to persist a temporary browser view. */}
}

export function SeriesFinalPanel({creation,assets}:{creation:Creation;assets:readonly AssetMeta[]}){
  const frozen=creation.snapshot.storyboard!;
  const scope={planId:frozen.planId,shotId:frozen.shot.id};
  const pendingKey='yingzuo.series.final.pending.v1.'+scope.planId+'.'+scope.shotId;
  const [review,setReview]=useState<SeriesFinalReview>();
  const [preview,setPreview]=useState<SeriesFinalReview>();
  const [receipt,setReceipt]=useState<SeriesFinalReceipt>();
  const [unknown,setUnknown]=useState(()=>pendingSelection(pendingKey));
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState<'read'|'select'|'check'>();
  const active=useRef<object|undefined>(undefined);
  useLayoutEffect(()=>()=>{active.current=undefined;},[]);
  const name=(id:string)=>assets.find(asset=>asset.id===id&&!asset.deletedAt)?.name??'原图片当前无法查看';
  const same=review?.candidate?.creationVersion===review?.selection?.creationVersion;

  function matches(result:SeriesFinalReceipt,request:{requestId:string;creationVersion:string}){
    return result.requestId===request.requestId&&result.selection.creationVersion===request.creationVersion&&
      result.selection.planId===scope.planId&&result.selection.shotId===scope.shotId;
  }

  async function read(){
    if(active.current)return;
    const token={};
    active.current=token;
    setBusy('read');
    setNotice('');
    try{
      const request:SeriesFinalRequest={op:'read',...scope,creationId:creation.id};
      const result=await rpc<SeriesFinalReview>(seriesFinalOperation,{request});
      if(active.current===token)setReview(result);
    }catch(error){
      if(active.current===token){
        setReview(undefined);
        setNotice(error instanceof Error?error.message:'暂时无法核对本镜正式片。');
      }
    }finally{
      if(active.current===token){active.current=undefined;setBusy(undefined);}
    }
  }

  async function select(bound:SeriesFinalReview){
    if(active.current||!bound.candidate||unknown||pendingSelection(pendingKey))return;
    const token={};
    const request:SeriesFinalRequest={op:'select',...scope,creationId:bound.candidate.creationId,
      creationVersion:bound.candidate.creationVersion,expectedReviewRevision:bound.reviewRevision,requestId:crypto.randomUUID()};
    const pending={requestId:request.requestId,creationVersion:request.creationVersion};
    storePendingSelection(pendingKey,pending,request.requestId);
    active.current=token;
    setBusy('select');
    setNotice('');
    setPreview(undefined);
    try{
      const result=await rpc<SeriesFinalReceipt>(seriesFinalOperation,{request});
      if(active.current!==token)return;
      if(!matches(result,request)){
        setUnknown(pending);
        return;
      }
      storePendingSelection(pendingKey,undefined,request.requestId);
      setReceipt(result);
      setReview({reviewRevision:result.selection.reviewRevision,candidate:bound.candidate,selection:result.selection});
    }catch(error){
      if(active.current===token){
        const message=error instanceof Error?error.message:'';
        if(['正式片或候选已变化，请重新核对后确认','找不到可用于正式片的原任务和图片','正式片请求格式无效'].includes(message)){
          storePendingSelection(pendingKey,undefined,request.requestId);
          setReview(undefined);
          setNotice(message);
        }else setUnknown(pending);
      }
    }finally{
      if(active.current===token){active.current=undefined;setBusy(undefined);}
    }
  }

  async function check(){
    if(active.current||!unknown)return;
    const token={};
    active.current=token;
    setBusy('check');
    setNotice('');
    try{
      const request:SeriesFinalRequest={op:'check',...scope,requestId:unknown.requestId};
      const result=await rpc<SeriesFinalReceipt|null>(seriesFinalOperation,{request});
      if(active.current!==token)return;
      if(!result||!matches(result,unknown)){
        setNotice('尚未读到对应的原回执，结果仍待核对。');
        return;
      }
      setReceipt(result);
      storePendingSelection(pendingKey,undefined,unknown.requestId);
      setUnknown(undefined);
      setReview(undefined);
    }catch{
      if(active.current===token)setNotice('本次未能核对原操作，可再次查询原号码。');
    }finally{
      if(active.current===token){active.current=undefined;setBusy(undefined);}
    }
  }

  return <section className="series-final-panel" aria-label="本镜正式片">
    <h4>本镜正式片</h4>
    <button type="button" className="button small" disabled={!!busy} onClick={()=>void read()}>
      {busy==='read'?'正在核对…':review?'刷新本镜正式片':'核对本镜正式片'}
    </button>
    {review&&<p role="status">{review.selection?'当前正式片 · '+name(review.selection.assetId):'本镜还未确定正式片'}
      {' · 评片修订 '+review.reviewRevision}</p>}
    {review?.candidate&&!same&&<button type="button" className="button small" disabled={!!busy||!!unknown}
      onClick={()=>setPreview(review)}>{review.selection?'替换正式片':'设为本镜正式片'}</button>}
    {busy==='select'&&<p role="status">正在保存本镜正式片…</p>}
    {receipt&&<p>正式片操作号 {receipt.requestId}{receipt.previousSelection&&
      ' · 原正式片 '+name(receipt.previousSelection.assetId)}</p>}
    {unknown&&<>
      <p role="status">结果待核对 · 原操作号 {unknown.requestId}。</p>
      <button type="button" className="button small" disabled={!!busy} onClick={()=>void check()}>
        {busy==='check'?'正在核对原回执…':'核对原选片回执'}
      </button>
    </>}
    {notice&&<p role="alert">{notice}</p>}
    {preview?.candidate&&<Modal title={preview.selection?'确认替换本镜正式片':'确认设为本镜正式片'}
      onClose={()=>setPreview(undefined)}>
      <dl className="metadata">
        <dt>当前正式片</dt><dd>{preview.selection?name(preview.selection.assetId):'尚未确定'}</dd>
        <dt>待选作品</dt><dd>{name(preview.candidate.assetId)}</dd>
        <dt>候选分镜修订</dt><dd>{preview.candidate.planRevision}</dd>
        <dt>评片修订</dt><dd>{preview.reviewRevision}</dd>
      </dl>
      <p>保存此镜头的正式片记录，原作品和冻结镜头仍可查看。</p>
      <div className="actions">
        <button type="button" className="button" onClick={()=>setPreview(undefined)}>取消选片</button>
        <button type="button" className="primary" onClick={()=>void select(preview)}>确认保存正式片</button>
      </div>
    </Modal>}
  </section>;
}
