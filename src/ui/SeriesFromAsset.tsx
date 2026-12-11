import {useRef,useState} from 'react';
import type {AppState,AssetMeta,CreateRequest,Job,Provider,Ratio} from '../shared/types';
import type {StoryboardPlan,StoryboardPreview} from '../shared/storyboard';
import {getState,rpc} from './api';
import {providerName} from './ProviderSwitch';
import {preparationReferences} from './preparationReferences';
import {StoryboardEditor} from './Storyboard';

export function isSeriesSource(asset:AssetMeta){
 return asset.kind==='source'&&asset.deletedAt===undefined&&
  !(asset as AssetMeta&{categoryReverseMaterial?:unknown}).categoryReverseMaterial;
}

function findSeriesSource(state:AppState,id:string){
 const asset=state.assets.find(item=>item.id===id&&isSeriesSource(item));
 return asset&&!preparationReferences(state).some(reference=>reference.asset.id===id)?asset:undefined;
}

export function SeriesFromAsset({assetId,state,provider,ratio,onClose,onJob,notify}:{
 assetId:string;
 state:AppState;
 provider:Provider;
 ratio:Ratio;
 onClose:()=>void;
 onJob:(id:string)=>void;
 notify:(message:string,error?:boolean)=>void;
}){
 const [plan,setPlan]=useState<StoryboardPlan>();
 const [busy,setBusy]=useState(false);
 const submitting=useRef(false);
 const asset=findSeriesSource(state,assetId);

 function request(source:AssetMeta,storyboard:StoryboardPlan,shotIds?:readonly string[]):CreateRequest{
  return {kind:'generate',mode:'reference',batch:'series',sourceId:source.id,storyboard,provider,ratio,prompt:'',
   inputs:{source:true,identity:false,recipe:false,decompose:false,white:false},
   preserve:[],preserveFrom:{identity:[],reference:[]},modifications:'',modificationReferences:[],
   ...(shotIds?{storyboardShotIds:[...shotIds]}:{})};
 }

 async function preview(shotId:string){
  if(!asset||!plan)throw Error('请先选择可用素材和分镜');
  const [result]=await rpc<StoryboardPreview[]>('storyboard.preview',{request:request(asset,plan,[shotId])});
  return result;
 }

 async function submit(shotIds?:readonly string[]){
  if(!asset||!plan||submitting.current)return;
  if(shotIds&&(!shotIds.length||shotIds.some(id=>!plan.shots.some(shot=>shot.id===id))))return;
  submitting.current=true;
  setBusy(true);
  try{
   const current=await getState();
   const source=findSeriesSource(current,assetId);
   if(!source||source.createdAt!==asset.createdAt)throw Error('素材已变化，请返回重新选择');
   const jobs=await rpc<Job[]>('job.create',{request:request(source,plan,shotIds)});
   notify('本次对应 '+jobs.length+' 镜任务，可在任务中心查看');
  }catch(error){
   notify((error as Error).message,true);
  }finally{
   submitting.current=false;
   setBusy(false);
  }
 }

 if(!asset)return <p role="status">素材已不可用，请返回重新选择。</p>;
 return <>
  <p>本套使用「{asset.name}」作为样片。不会修改当前工作台草稿。请先选分镜，再确认生成范围。</p>
  <p className="muted">生图通道 {providerName(provider)} · 工作台画幅 {ratio}</p>
  <StoryboardEditor value={plan} onChange={setPlan} onPreview={preview} onShoot={id=>void submit([id])}
   onShootSelected={ids=>void submit(ids)} onJob={onJob} assets={state.assets} jobs={state.jobs} activeRefs={['source']}
   contextKey={JSON.stringify([asset.id,asset.createdAt,ratio,provider])} disabled={busy}/>
  <div className="actions sticky-actions">
   {plan&&<button type="button" className="primary" disabled={busy} onClick={()=>void submit()}>生成全部 {plan.shots.length} 镜</button>}
   <button type="button" className="button" disabled={busy} onClick={onClose}>返回素材</button>
  </div>
 </>;
}
