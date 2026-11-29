import {useLayoutEffect,useRef,useState} from 'react';
import {assertProfessionalMixPreview,professionalMixExclusions,professionalMixReviewOperation,type ProfessionalMixReadback} from '../shared/professional-mix';
import type {InstalledAgentOpen,InstalledAgentCalls} from '../shared/installed-agent';
import type {RecipeIdentity} from './RecipeInspection';
import {PlanTransactionReview,type ActivePlanTransaction} from './global-creative-agent/PlanTransactionReview';
import {rpc} from './api';

const key='camera_variation/aspect_ratio';
const statuses={available:'可以核对',same:'当前值一致',locked:'字段已锁定',conflict:'来源有冲突',unknown:'当前配置未就绪',unmapped:'当前范围缺少映射',manual:'保留手写值'};
const closeSession=(sessionId:string)=>rpc('professionalMix.ratio.close',{sessionId}).catch(()=>{});

export function ProfessionalRatioReview({identity}:{identity:RecipeIdentity}){
  const [readback,setReadback]=useState<ProfessionalMixReadback>();
  const [session,setSession]=useState<InstalledAgentOpen>();
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const visit=useRef(0);
  const openedId=useRef('');
  useLayoutEffect(()=>()=>{visit.current++;if(openedId.current)void closeSession(openedId.current);},[]);

  async function inspect(){
    const current=++visit.current;
    setBusy(true);setNotice('');setReadback(undefined);
    try{
      const result=await rpc<ProfessionalMixReadback>(professionalMixReviewOperation,{request:{sources:[{id:identity.id,version:identity.version,role:'main'}],scope:{kind:'workbench'},selected:[key]}});
      if(current===visit.current)setReadback(result);
    }catch(error){if(current===visit.current)setNotice(error instanceof Error?error.message:'无法核对画幅');}
    finally{if(current===visit.current)setBusy(false);}
  }
  const handoff=readback?.handoff;
  async function open(){
    if(!handoff)return;
    const current=++visit.current;
    setBusy(true);setNotice('');
    try{
      const result=await rpc<InstalledAgentOpen>('professionalMix.ratio.open',{planId:identity.id,version:identity.version});
      if(current!==visit.current){void closeSession(result.sessionId);return;}
      try{
        if(!result.plan||!result.canApply)throw Error('当前工作台未授予画幅采用权限');
        professionalMixExclusions(handoff,result.plan);
      }catch(error){void closeSession(result.sessionId);throw error;}
      openedId.current=result.sessionId;setSession(result);
    }catch(error){if(current===visit.current)setNotice(error instanceof Error?error.message:'无法打开画幅差异');}
    finally{if(current===visit.current)setBusy(false);}
  }
  const sessionId=session?.sessionId;
  function call<K extends 'preview'|'confirm'|'check'|'undoPreview'|'undoConfirm'|'undoCheck'>(operation:K,fields:Omit<InstalledAgentCalls[`agent.${K}`]['args'],'sessionId'>){
    return rpc<InstalledAgentCalls[`agent.${K}`]['result']>('professionalMix.ratio.'+operation,{sessionId,...fields});
  }
  const transaction:ActivePlanTransaction|undefined=session?.plan&&handoff?{plan:session.plan,port:{
    async preview(_plan,excluded){
      const result=await call('preview',{excluded});
      if(result.ok){
        assertProfessionalMixPreview(handoff,result.value);
        if(result.value.rows[0]?.ratio?.before!==readback.workbenchRatio)return {ok:false,reason:'STALE'};
      }
      return result;
    },
    confirm:approval=>call('confirm',approval),check:operationId=>call('check',{operationId}),
  },undo:{
    previewUndo:originalOperationId=>call('undoPreview',{originalOperationId}),
    undo:(originalOperationId,approval)=>call('undoConfirm',{originalOperationId,...approval}),
    checkUndo:operationId=>call('undoCheck',{operationId}),
  }}:undefined;
  const row=readback?.view.rows.find(item=>item.key===key);
  return <section aria-label="方案画幅">
    {!transaction&&<button type="button" className="button" disabled={busy} onClick={()=>void inspect()}>查看画幅差异</button>}
    {row&&<p>当前画幅 {readback?.workbenchRatio??'未记录'} · 方案 {row.options[0]?.label} · {statuses[row.status]}</p>}
    {readback&&!row&&<p role="status">此版本没有可核对的画幅。</p>}
    {handoff&&!transaction&&<button type="button" className="button" disabled={busy} onClick={()=>void open()}>核对本次画幅</button>}
    {transaction&&session&&<PlanTransactionReview {...transaction} offered session={{sessionId:session.sessionId,scopeRevision:session.scopeRevision,connected:true,scopeLabel:'单张工作台画幅'}}/>}
    {notice&&<p role="status">{notice}</p>}
  </section>;
}
