import {imageFunctions,type ImageFunction} from '../shared/function-bindings';
import {useEffect,useState} from 'react';
import {DEFAULT_EVOLINK,EVOLINK_MODELS,EVOLINK_DASHBOARD,evolinkInput} from '../shared/evolink';
import type {EvolinkOptions,EvolinkStatus} from '../shared/evolink';
import type {Preferences} from '../shared/types';
import {rpc} from './api';
import {resolveRecipeRoute} from '../shared/recipe-precedence';
export function EvolinkOptionsFields({value=DEFAULT_EVOLINK,disabled=false,onChange}:{value?:EvolinkOptions;disabled?:boolean;onChange:(value:EvolinkOptions)=>void}){
 const model=EVOLINK_MODELS.find(m=>m.id===value.model)!;
 return <div className="evolink-options"><label>生图模型<select aria-label="EvoLink 生图模型" disabled={disabled} value={value.model} onChange={e=>{const next=EVOLINK_MODELS.find(m=>m.id===e.target.value)!;onChange({...value,model:next.id,resolution:(next.resolutions as readonly string[]).includes(value.resolution)?value.resolution:next.resolutions[0]});}}>{EVOLINK_MODELS.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
 <label>分辨率<select aria-label="EvoLink 分辨率" disabled={disabled} value={value.resolution} onChange={e=>onChange({...value,resolution:e.target.value as EvolinkOptions['resolution']})}>{model.resolutions.map(r=><option key={r}>{r}</option>)}</select></label>
 {value.model==='gpt-image-2'&&<label>质量<select aria-label="EvoLink 质量" disabled={disabled} value={value.quality} onChange={e=>onChange({...value,quality:e.target.value as EvolinkOptions['quality']})}><option value="low">快速</option><option value="medium">标准</option><option value="high">精细</option></select></label>}
 </div>;
}
export function FunctionSettings({prefs,notify,initialFunction,expanded=false}:{
 prefs:Preferences;notify:(message:string,error?:boolean)=>void;initialFunction?:ImageFunction;expanded?:boolean;
}){
 const [id,setId]=useState<ImageFunction>(initialFunction??'generate');
 const saved=prefs.functionDefaults?.images[id];
 const revision=prefs.functionDefaults?.revision??0;
 const [value,setValue]=useState(saved??prefs.evolink??DEFAULT_EVOLINK);
 const [basis,setBasis]=useState(revision);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{setValue(saved??prefs.evolink??DEFAULT_EVOLINK);setBasis(revision);},[id,saved?.model,saved?.resolution,saved?.quality,revision,prefs.evolink?.model,prefs.evolink?.quality,prefs.evolink?.resolution]);
 async function commit(inherit:boolean){
  setBusy(true);
  try{await rpc('functionBindings.save',{expectedRevision:basis,functionId:id,options:inherit?null:value});notify('功能模型设置已保存');}
  catch(e){notify((e as Error).message,true);}finally{setBusy(false);}
 }
 return <details data-function-settings tabIndex={-1} open={expanded||undefined}><summary>按功能设置生图模型</summary>
  <label>生图功能<select value={id} onChange={e=>setId(e.target.value as ImageFunction)}>{Object.entries(imageFunctions).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label>
  <p>{saved?'此功能使用独立设置':'此功能跟随通道默认设置'}。选择 EvoLink 通道的新任务在创建时冻结模型和参数。</p>
  <EvolinkOptionsFields value={value} disabled={busy} onChange={setValue}/>
  <button className="button small" disabled={busy} onClick={()=>void commit(false)}>保存此功能设置</button>
  <button className="button small" disabled={busy||!saved} onClick={()=>void commit(true)}>恢复通道默认</button>
 </details>;
}
export function ConnectionEvidence({status}:{status?:EvolinkStatus}){
 if(!status)return <p>连接尚未检查</p>;
 if(!status.connected)return <p role="status" className="job-error">连接未通过，请在本机检查 EvoLink 登录或连接器状态。</p>;
 const keyState=status.reverseKeyConfigured===undefined?'未报告':status.reverseKeyConfigured?'连接器已读取':'连接器尚未读取 EVOLINK_API_KEY';
 return <>
  <p role="status" className="evolink-connected">已连接{status.version&&` · CLI ${status.version}`}</p>
  <p>账户余额：{status.balanceCredits!==undefined&&`${status.balanceCredits} 积分`}{status.balanceCredits!==undefined&&status.balanceUsd!==undefined?' · ':''}{status.balanceUsd!==undefined&&`${status.balanceUsd} USD`}{status.balanceCredits===undefined&&status.balanceUsd===undefined?'未报告':''}</p>
  <p>Gemini 4 Neon 密钥：{keyState}</p>
 </>;
}
export function EvolinkSettings({prefs,notify}:{prefs:Preferences;notify:(message:string,error?:boolean)=>void}){
 const [status,setStatus]=useState<EvolinkStatus>(),[busy,setBusy]=useState(false);
 const [verified,setVerified]=useState<{basis:string;summary:string}>();
 const current=prefs.evolink??DEFAULT_EVOLINK;
 function verifyLocal(){
   try{
     const route=resolveRecipeRoute('image',[{level:prefs.evolink?'function-default':'capability-default',model:current.model,
       compatible:EVOLINK_MODELS.some(model=>model.id===current.model&&(model.resolutions as readonly string[]).includes(current.resolution))}]);
     if(route.state!=='selected')throw Error('所选模型与分辨率无法用于当前生图通道');
     const sample=evolinkInput('本地配置检查','1:1',[],current);
     setVerified({basis:JSON.stringify(current),summary:[route.from==='function-default'?'本机生图设置':'生图能力默认',route.model,sample.resolution??sample.quality,sample.resolution?sample.quality:undefined].filter(Boolean).join(' · ')});
   }catch(error){notify(error instanceof Error?error.message:'本地配置无效',true);}
 }
 async function save(value:EvolinkOptions){setBusy(true);try{await rpc('prefs.save',{prefs:{evolink:value}});notify('EvoLink 模型设置已保存，新任务生效');}catch(e){notify((e as Error).message,true);}finally{setBusy(false);}}
 async function check(){setBusy(true);try{const result=await rpc<EvolinkStatus>('evolink.status');setStatus(result);if(!result.connected)notify('EvoLink 连接未通过',true);}catch(e){setStatus({connected:false,error:(e as Error).message});}finally{setBusy(false);}}
 return <section className="settings-section"><div className="section-heading"><div><span className="eyebrow">API 图片生成</span><h3>EvoLink</h3></div><button className="button small" disabled={busy} onClick={()=>void check()}>{busy?'处理中…':'检查 EvoLink 连接'}</button></div>
 <p className="muted">Seedream 5.5 的 1K 和 1.5K 优先使用本机 API 密钥，其余档位通过已登录的 EvoLink CLI 提交。点击生成直接提交，费用以 EvoLink 实际结算为准。EvoLink 文字反推使用 Gemini 4 Neon，连接器从本机环境变量 EVOLINK_API_KEY 读取密钥；拆解、白模、人物卡三视图和成片使用所选生图通道。</p>
 <EvolinkOptionsFields value={prefs.evolink} disabled={busy} onChange={value=>void save(value)}/>
 <button type="button" className="button small" disabled={busy} onClick={verifyLocal}>核验本地请求参数</button>
 {verified?.basis===JSON.stringify(current)&&<p role="status">本地请求参数校验通过 · {verified?.summary}</p>}
 <ConnectionEvidence status={status}/>
 <p className="settings-footnote">默认 Seedream 5.5：最多 10 张参考图，支持 1K、1.5K 和 2K。GPT Image 2 最多 16 张；Seedream 4.5 最多 14 张、单图 10 MiB，提示词也有较短上限。超限会提示，不自动删图或截断。已提交的 API 任务不能通过关闭工作台停止；远端结果不明时只核对原任务。</p>
 <FunctionSettings prefs={prefs} notify={notify}/>
 <a className="text-button" href={EVOLINK_DASHBOARD} target="_blank" rel="noreferrer">打开 EvoLink 控制台</a>
 </section>;
}
