import {useRef,useState} from 'react';
import type {AppState,CreateRequest,Job} from '../shared/types';
import {ACTIVE_STATUSES} from '../shared/domain';
import {rpc} from './api';
import {channelCheckPreviews} from './web-check-render';

const PROMPT='映作双图通道检查：请生成一张 4:3 横幅静物摄影。第1张附件提供蓝色立方体的形状和颜色，第2张附件提供橙色球体的形状和颜色。蓝色立方体放在左侧、橙色球体放在右侧，同时置于浅灰色桌面上；两者完整可见、彼此不遮挡，使用一致的柔和棚拍光线和自然投影。输出一张新的完整图片。';
type Props={state:AppState;disabled:boolean;notify:(text:string,error?:boolean)=>void;onRefresh:()=>Promise<void>};
export function WebChannelCheck({state,disabled,notify,onRefresh}:Props){
 const images=channelCheckPreviews();
 const locked=useRef(false),[busy,setBusy]=useState(false),[submitted,setSubmitted]=useState<Job>();
 const checks=state.jobs.filter(job=>job.snapshot.provider==='chatgpt'&&job.snapshot.prompt===PROMPT).sort((a,b)=>b.createdAt-a.createdAt);
 const current=submitted?(state.jobs.find(job=>job.id===submitted.id)??submitted):checks[0];
 const occupied=[...checks,...(current?[current]:[])].some(job=>ACTIVE_STATUSES.has(job.status)||job.status==='interrupted');
 const recovered=current?.status==='done'&&current.resultIds.some(id=>state.assets.some(asset=>asset.id===id&&!asset.deletedAt&&asset.creationId&&state.creations.some(creation=>creation.id===asset.creationId&&creation.jobId===current.id&&creation.assetId===id)));
 async function start(){
  if(locked.current||disabled||occupied)return;locked.current=true;setBusy(true);
  try{
   const first=await rpc<{id:string}>('asset.add',{dataUrl:images.blue,name:'通道检查 · 蓝色立方体',setDraft:false});
   const second=await rpc<{id:string}>('asset.add',{dataUrl:images.orange,name:'通道检查 · 橙色球体',setDraft:false});
   const request:CreateRequest={provider:'chatgpt',kind:'generate',operation:'create',mode:'reference',sourceId:first.id,characterId:'',prompt:PROMPT,ratio:'4:3',count:1,batch:'variants',variables:{},preserveFrom:{identity:[],reference:[]},preserve:[],modifications:'',modificationReferences:[{assetId:second.id,instruction:'使用这张图中的橙色球体，放在蓝色立方体右侧。'}],forceNew:true};
   const jobs=await rpc<Job[]>('job.create',{request});if(!jobs[0])throw new Error('未收到检查任务，请查看任务队列确认');
   setSubmitted(jobs[0]);notify('双图检查已加入任务队列，生成后自动回到相册');await onRefresh();
  }catch(error){notify((error as Error).message,true);}finally{locked.current=false;setBusy(false);}
 }
 return <div className="web-channel-check">
  <h4>验证双图通道</h4>
  <p className="muted">用这两张本机绘制的静物图生成 1 张新图，完成后自动存入映作相册。会使用一次 ChatGPT 生图额度。</p>
  {state.prefs.chatgptConversationUrl&&<p className="muted">本次在上方已选固定对话中执行。</p>}
  <div className="actions"><img src={images.blue} alt="检查素材：蓝色立方体" width={64} height={64}/><img src={images.orange} alt="检查素材：橙色球体" width={64} height={64}/><button className="button small" aria-label="验证双图通道" disabled={disabled||busy||occupied} onClick={()=>void start()}>{busy?'正在提交…':'验证双图通道'}</button></div>
  {current&&<p role="status" data-testid="web-channel-check-status">{recovered?'检查图片已回收到映作相册':current.status==='interrupted'?'检查任务待核对，请在任务队列核对原任务':current.status==='failed'?`检查未完成：${current.error||current.stage}`:current.status==='done'?'任务已完成，请在任务队列查看结果':current.status==='cancelled'?'检查任务已取消':current.stage||'检查任务已加入队列'}</p>}
 </div>;
}
