import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {ShotBudget} from '../../shared/prompt-budget';
import {providerName} from '../ProviderSwitch';

const number=(value:number)=>value.toLocaleString('zh-CN');
const outcomes:Record<ShotBudget['outcome'],string>={
  'within-local-limits':'已核对本地上限',
  overflow:'超出本地上限，请编辑后重新核对',
  incomplete:'当前资料不完整',
};
const units:Record<string,string>={
  utf16CodeUnits:'UTF-16 单元',unicodeCodePoints:'Unicode 码点',utf8Bytes:'UTF-8 字节',
  images:'张',imageBytes:'图片字节',
};
const stages:Record<ShotBudget['stage'],string>={
  'draft-composition':'草稿正文','compiled-prompt':'编译正文','native-request':'原生请求',
  'evolink-envelope':'EvoLink 包装','codex-envelope':'Codex 包装','web-envelope':'网页消息包装',
};
function channel(provider:string){
  return provider==='codex'||provider==='chatgpt'||provider==='evolink'?providerName(provider):provider;
}

export function PromptBudgetDetails({shots}:{shots:readonly ShotBudget[]}){
  if(!shots.length)return <p role="status">当前没有可核对的镜头。</p>;
  return <ol className="creative-budget-list">
    {shots.map((shot,index)=><li key={shot.shotId}>
      <details open={index===0||shot.outcome==='overflow'}>
        <summary>第 {index+1} 项 · {shot.shotId} · {shot.ratio} · {outcomes[shot.outcome]}</summary>
        <p>{channel(shot.selectedProvider)} · {shot.selectedModelOrUnknown==='UNKNOWN'?'模型未确定':shot.selectedModelOrUnknown}
          {shot.selectedResolution?' · '+shot.selectedResolution:''} · {stages[shot.stage]}</p>
        {shot.provisional&&<p>预检计量，实际提交时需再次核对。</p>}
        <dl className="creative-budget-measures">
          <div><dt>UTF-16 单元</dt><dd>{number(shot.measured.utf16CodeUnits)}</dd></div>
          <div><dt>Unicode 码点</dt><dd>{number(shot.measured.unicodeCodePoints)}</dd></div>
          <div><dt>UTF-8 字节</dt><dd>{number(shot.measured.utf8Bytes)}</dd></div>
        </dl>
        {shot.compilation&&<section aria-label="执行提示词">
          <p>完整 {number(shot.compilation.originalCharacters)} 字 · 预计 {number(shot.compilation.originalEstimatedTokens)} Token
            {' · '}执行 {number(shot.compilation.characters)} 字 · 预计 {number(shot.compilation.estimatedTokens)} Token</p>
          <p>模型输入上限 {number(shot.compilation.inputTokens)} Token · 经验目标 {number(shot.compilation.safeCharacters)} 字
            {' · '}{shot.compilation.status==='blocked'?'超出预计上限，待精简或切换模型':
              shot.compilation.status==='near'?'接近上限':'符合预计预算'}</p>
          {!!shot.compilation.changes.length&&<ul>{shot.compilation.changes.map(change=><li key={change}>{change}</li>)}</ul>}
          <details><summary>完整提示词</summary><pre style={{whiteSpace:'pre-wrap'}}>{shot.compilation.full}</pre></details>
          <details><summary>实际执行提示词</summary><pre style={{whiteSpace:'pre-wrap'}}>{shot.compilation.execution}</pre></details>
        </section>}
        <details>
          <summary>各层计量与本地上限</summary>
          <ol>{shot.stages.map(layer=><li key={layer.stage}>
            <strong>{stages[layer.stage]}</strong>
            <p>{number(layer.measured.utf16CodeUnits)} UTF-16 单元 · {number(layer.measured.unicodeCodePoints)} Unicode 码点 · {number(layer.measured.utf8Bytes)} UTF-8 字节</p>
            {layer.applicableLocalLimits.length>0?<p>上限 {layer.applicableLocalLimits
              .map(limit=>number(limit.max)+' '+(units[limit.unit]??limit.unit)).join(' · ')}</p>:<p>这一层没有已知的本地上限。</p>}
          </li>)}</ol>
        </details>
        {!!shot.violations.length&&<ul aria-label="超限项目">{shot.violations.map((issue,i)=><li key={i}>
          {stages[issue.stage]} · {issue.ordinal!==undefined?'参考 '+issue.ordinal+' · ':''}
          实际 {number(issue.actual)} / 上限 {number(issue.max)} {units[issue.unit]??issue.unit}
        </li>)}</ul>}
        {shot.orderedImages.length>0?<ol aria-label="参考图实际顺序">{shot.orderedImages.map(image=><li key={image.ordinal}>
          {image.ordinal} · {image.role} · {image.assetId} · {image.actualByteLengthOrUnknown===null
            ?'实际字节未知':number(image.actualByteLengthOrUnknown)+' 字节'}
          {typeof image.applicableLocalLimit==='number'?' / 上限 '+number(image.applicableLocalLimit)+' 字节':''}
        </li>)}</ol>:<p>当前镜头没有参考图。</p>}
        {!!shot.unknowns.length&&<ul aria-label="未知项">{shot.unknowns.map(item=><li key={item}>{item}</li>)}</ul>}
      </details>
    </li>)}
  </ol>;
}

export function PromptBudgetPanel({revision,read,initialRead=false}:{revision:string;read():Promise<ShotBudget[]>;initialRead?:boolean}){
  const [report,setReport]=useState<{revision:string;shots:ShotBudget[]}>();
  const [busy,setBusy]=useState(false);
  const [issue,setIssue]=useState('');
  const inFlight=useRef<object|undefined>(undefined),current=useRef(revision);
  useLayoutEffect(()=>{current.current=revision;},[revision]);
  useLayoutEffect(()=>()=>{inFlight.current=undefined;},[]);
  useEffect(()=>{if(initialRead)void inspect();},[initialRead]);

  async function inspect(){
    if(inFlight.current)return;
    const attempt={};
    inFlight.current=attempt;
    setBusy(true);setIssue('');setReport(undefined);
    try{
      const shots=await read();
      if(inFlight.current!==attempt)return;
      if(current.current!==revision){setIssue('工作台输入已变化，请重新核对。');return;}
      setReport({revision,shots});
    }catch(error){
      if(inFlight.current===attempt)setIssue(current.current!==revision?'工作台输入已变化，请重新核对。':
        error instanceof Error?error.message:'未能读取预算。');
    }finally{
      if(inFlight.current===attempt){inFlight.current=undefined;setBusy(false);}
    }
  }
  return <section className="creative-budget" aria-label="提示词与参考预算">
    <button type="button" className="button" aria-disabled={busy} onClick={()=>void inspect()}>
      {busy?'正在核对…':'核对本次输入'}
    </button>
    {issue&&<p role="status">{issue}</p>}
    {report&&report.revision===revision&&<PromptBudgetDetails shots={report.shots}/>}
    {report&&report.revision!==revision&&<p role="status">工作台输入已变化，请重新核对。</p>}
  </section>;
}
