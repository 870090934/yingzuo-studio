import {useEffect,useRef,useState} from 'react';
import type {CategoryActionDiscovery,CategoryActionEffect,CategoryActionPreview,CategoryActionReceipt,CategoryActionRow,CategoryActionSelections} from '../../shared/category-reverse-actions';
import {Modal} from '../common';
import {categoryRequest,clearPending,newPreviewIntent,operationKind,pendingOperations,receiptOperations,rememberReceipt,runOperation,type Attempt,type Output} from './client';
import {categoryLabels} from './CategoryReverseRuns';

export interface ActionOutput {output:Output;outputSetId:string;track:Attempt['track']}
type Choice={selections:CategoryActionSelections;referenceId?:string;parameterId?:string;keys:string[]};
const actionLabels={saveAsset:'资产保存',referenceImage:'参考引用',adoptParameters:'专业配置采用'} as const;
const effectLabels={ready:'待确认','already-present':'已存在',blocked:'不可用',conflict:'有冲突'} as const;
const inactiveSelections:CategoryActionSelections={saveAsset:false,referenceImage:false,adoptParameters:false};

function describe(value:unknown){
  return value===undefined||value===null?'（空）':typeof value==='string'?value:JSON.stringify(value);
}

function EffectList({rows,completed=false}:{rows:CategoryActionEffect[];completed?:boolean}){
  return <ul className="category-reverse-effects">{rows.map(row=><li key={row.actionId}>
    <strong>{actionLabels[row.action]} · {completed&&row.status==='ready'?'已执行':effectLabels[row.status]??row.status}</strong>
    {row.targetId&&<p>目标 {row.targetId} · 修订 {row.targetRevision} {row.key??''}</p>}
    {(row.before!==undefined||row.after!==undefined)&&<p>{describe(row.before)} → {describe(row.after)}</p>}
    {row.reason&&<p>{row.reason}</p>}
  </li>)}</ul>;
}

export function CategoryReverseActions({sourceAssetId,outputs,removeOutput,onDraftChanged}:{
  sourceAssetId:string;outputs:ActionOutput[];removeOutput:(outputId:string)=>void;onDraftChanged:()=>void;
}){
  const [discoveries,setDiscoveries]=useState<Record<string,CategoryActionDiscovery>>({});
  const [choices,setChoices]=useState<Record<string,Choice>>({});
  const [loading,setLoading]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [review,setReview]=useState<{kind:'confirm'|'undo';preview:CategoryActionPreview;receiptId?:string}>();
  const [receipt,setReceipt]=useState<CategoryActionReceipt>();
  const [undoIds,setUndoIds]=useState<string[]>([]);
  const writing=useRef(false);
  const pendingScope=sourceAssetId+'|actions';
  const intent=useRef<string|undefined>(undefined);
  function invalidate(){
    const previous=intent.current;intent.current=undefined;
    if(previous)void categoryRequest({op:'invalidate-actions',intentId:previous}).catch(()=>{});
  }
  function dismiss(){invalidate();setReview(undefined);}
  useEffect(()=>()=>invalidate(),[outputs]);

  useEffect(()=>{
    if(!outputs.length)return;
    let current=true;
    setLoading(true);
    void Promise.allSettled(outputs.map(({output})=>categoryRequest<CategoryActionDiscovery>({
      op:'discover-actions',outputId:output.outputId,outputRevision:output.outputRevision,
    }))).then(results=>{
      if(!current)return;
      const available:Record<string,CategoryActionDiscovery>={};
      for(const [index,item] of results.entries()){
        if(item.status==='fulfilled')available[outputs[index].output.outputId]=item.value;
      }
      setDiscoveries(available);
      setChoices(previous=>Object.fromEntries(Object.entries(available).map(([id,discovery])=>[
        id,previous[id]??{selections:{...inactiveSelections,saveAsset:discovery.actions.saveAsset.available},keys:[]},
      ])));
      setLoading(false);
    });
    return ()=>{current=false;};
  },[outputs,refresh]);

  if(!outputs.length&&!receipt&&!pendingOperations(pendingScope).length&&!receiptOperations(pendingScope).length)return null;

  function change(id:string,patch:Partial<Choice>){
    setChoices(values=>({...values,[id]:{...values[id],...patch}}));
    dismiss();
  }

  async function execute(request:()=>Promise<void>){
    if(writing.current)return;
    writing.current=true;setBusy(true);setMessage('');
    try{await request();}
    catch(error){setMessage(error instanceof Error?error.message:'请求结果待核对。');}
    finally{writing.current=false;setBusy(false);}
  }

  async function previewActions(){
    const rows:CategoryActionRow[]=[];
    for(const {output,outputSetId,track} of outputs){
      const choice=choices[output.outputId],discovery=discoveries[output.outputId];
      if(!choice||!discovery||!Object.values(choice.selections).some(Boolean))continue;
      const {selections}=choice;
      if(Object.entries(selections).some(([key,selected])=>selected&&!discovery.actions[key as keyof CategoryActionSelections].available)){
        throw Error('所选权限或目标已变化，请重新读取可用处置。');
      }
      if(!output.identity)throw Error('缺少原结果身份，请重新读取结果。');
      const row:CategoryActionRow={...output.identity,outputSetId,outputId:output.outputId,outputRevision:output.outputRevision,track,selections};
      if(selections.referenceImage){
        const target=discovery.referenceTargets.find(item=>item.targetId===choice.referenceId);
        if(!target)throw Error('请先选择当前参考槽。');
        row.referenceTarget={targetId:target.targetId,targetRevision:target.targetRevision};
      }
      if(selections.adoptParameters){
        const target=discovery.parameterTargets.find(item=>item.targetId===choice.parameterId);
        if(!target||!choice.keys.length)throw Error('请先勾选拟采用的字段。');
        row.parameterTarget={targetId:target.targetId,targetRevision:target.targetRevision,keys:choice.keys};
      }
      rows.push(row);
    }
    if(!rows.length)return;
    const intentId=newPreviewIntent();intent.current=intentId;
    const preview=await categoryRequest<CategoryActionPreview>({op:'preview-actions',rows,intentId});
    if(intent.current!==intentId)return;
    setReview({kind:'confirm',preview});
  }

  async function submitReview(){
    if(!review?.preview.canConfirm||!review.preview.previewId||!review.preview.previewDigest)return;
    if(pendingOperations(pendingScope).length){dismiss();setMessage('同一来源有处置待核对，请先查询原操作。');return;}
    const {previewId,previewDigest}=review.preview;
    const request=review.kind==='undo'?{op:'undo-actions',previewId,previewDigest,receiptId:review.receiptId}:
      {op:'confirm-actions',previewId,previewDigest};
    setReview(undefined);
    const next=await runOperation<CategoryActionReceipt>(pendingScope,request);
    setReceipt(next);setUndoIds([]);setRefresh(value=>value+1);onDraftChanged();
  }

  async function previewUndo(){
    if(!receipt||!undoIds.length)return;
    const intentId=newPreviewIntent();intent.current=intentId;
    const preview=await categoryRequest<CategoryActionPreview>({op:'preview-undo-actions',receiptId:receipt.receiptId,actionIds:undoIds,intentId});
    if(intent.current!==intentId)return;
    setReview({kind:'undo',preview,receiptId:receipt.receiptId});
  }

  async function lookup(operationId:string){
    const next=await categoryRequest<CategoryActionReceipt|null>({op:'query-operation',operationId,sourceAssetId});
    if(!next?.receiptId){setMessage('暂未取得原处置回执，仍待核对。');return;}
    rememberReceipt(pendingScope,operationId,operationKind(operationId)??(next.kind==='undo'?'undo-actions':'confirm-actions'));
    clearPending(operationId);
    setReceipt(next);setUndoIds([]);setRefresh(value=>value+1);onDraftChanged();
  }

  const haveSelected=Object.values(choices).some(choice=>Object.values(choice.selections).some(Boolean));
  const pending=pendingOperations(pendingScope);
  return <section className="category-reverse-action-panel" aria-label="分类结果处置">
    <h3>分类结果处置</h3>
    {outputs.map(({output})=>{
      const id=output.outputId,discovery=discoveries[id],choice=choices[id];
      return <fieldset key={id} disabled={busy||loading}>
        <legend>{categoryLabels.get(output.categoryId)??output.categoryId} · {output.imageUrl?'图片':'文字'}</legend>
        {!discovery||!choice?<p>{loading?'正在读取可用处置…':'当前没有可读取的处置目标。'}</p>:<>
          {Object.entries(actionLabels).map(([key,label])=>{
            const action=key as keyof CategoryActionSelections,capability=discovery.actions[action];
            return <div key={action}><label className="check">
              <input type="checkbox" checked={choice.selections[action]} disabled={!capability.available}
                onChange={event=>change(id,{selections:{...choice.selections,[action]:event.target.checked}})}/>
              {label}
            </label>{!capability.available&&capability.reason&&<small className="muted">{capability.reason}</small>}
            {capability.requiresSave&&<small className="muted">首次引用需要一并保存资产。</small>}</div>;
          })}
          {choice.selections.referenceImage&&<label className="field">
            <span>参考目标</span>
            <select value={choice.referenceId??''} onChange={event=>change(id,{referenceId:event.target.value})}>
              <option value="">选择参考槽</option>
              {discovery.referenceTargets.map(item=><option key={item.targetId} value={item.targetId}>
                {item.label}{item.selectedForSending?' · 参与发送，预览时校验':''}
              </option>)}
            </select>
          </label>}
          {choice.selections.adoptParameters&&<>
            <label className="field">
              <span>专业目标</span>
              <select value={choice.parameterId??''} onChange={event=>change(id,{parameterId:event.target.value,keys:[]})}>
                <option value="">选择专业配置目标</option>
                {discovery.parameterTargets.map(item=><option key={item.targetId} value={item.targetId}>{item.label}</option>)}
              </select>
            </label>
            {discovery.parameterTargets.find(item=>item.targetId===choice.parameterId)?.keys.map(item=><div key={item.key}>
              <label className="check">
                <input type="checkbox" disabled={item.locked} checked={choice.keys.includes(item.key)}
                  onChange={event=>change(id,{keys:event.target.checked?[...choice.keys,item.key]:choice.keys.filter(key=>key!==item.key)})}/>
                {item.label}
              </label>
              {item.reason&&<small>{item.reason}</small>}
            </div>)}
          </>}
        </>}
        <button type="button" className="text-button" onClick={()=>removeOutput(id)}>取消选择此结果</button>
      </fieldset>;
    })}
    {outputs.length>0&&<div className="category-reverse-modes">
      <button type="button" className="button" disabled={busy||loading} onClick={()=>{dismiss();setRefresh(value=>value+1);}}>重新读取可用处置</button>
      <button type="button" className="primary" disabled={busy||loading||!haveSelected||pending.length>0}
        onClick={()=>void execute(previewActions)}>预览所选处置差异</button>
    </div>}
    {pending.map(id=><button type="button" className="button small" key={id} disabled={busy}
      onClick={()=>void execute(()=>lookup(id))}>核对原处置 {id.slice(0,8)}</button>)}
    {receiptOperations(pendingScope).length>0&&<details>
      <summary>历史处置回执</summary>
      {receiptOperations(pendingScope).map(item=><button type="button" className="text-button" key={item.operationId} disabled={busy}
        onClick={()=>void execute(()=>lookup(item.operationId))}>查看处置回执 {item.operationId.slice(0,8)}</button>)}
    </details>}
    {receipt&&<section aria-label="处置回执">
      <h4>处置回执 · {receipt.receiptId}</h4>
      <EffectList rows={receipt.rows} completed/>
      {receipt.kind==='confirm'&&receipt.rows.filter(row=>row.status!=='already-present').map(row=><label key={row.actionId} className="check">
        <input type="checkbox" checked={undoIds.includes(row.actionId)} disabled={busy} onChange={event=>{
          const selected=event.target.checked;
          setUndoIds(values=>selected?[...values,row.actionId]:values.filter(id=>id!==row.actionId));
        }}/>{actionLabels[row.action]} {row.key??''}
      </label>)}
      {receipt.kind==='confirm'&&<button type="button" className="button small" disabled={busy||!undoIds.length||pending.length>0}
        onClick={()=>void execute(previewUndo)}>预览撤销所选处置</button>}
    </section>}
    {message&&<p role="alert">{message}</p>}
    {review&&<Modal title={review.kind==='undo'?'确认撤销所选处置':'确认所选处置'} wide onClose={dismiss}>
      <EffectList rows={review.preview.rows}/>
      {review.preview.issues.map(issue=><p key={issue}>{issue}</p>)}
      <button type="button" className="primary" disabled={busy||!review.preview.canConfirm}
        onClick={()=>void execute(submitReview)}>确认{review.kind==='undo'?'撤销':'处置'}</button>
    </Modal>}
  </section>;
}
