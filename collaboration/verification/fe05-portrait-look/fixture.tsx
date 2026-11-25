import {useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import type {Difference, Receipt} from '../../../src/shared/portrait-look';
import {LookConfirmationDialog,LookOperationNotice,LookReceiptHistory,type LookNotice} from '../../../src/ui/portrait-look/PortraitLookOperations';
import {confirmationRows} from '../../../src/ui/portrait-look/operation-display';
import '../../../src/ui/portrait-look/portrait-look.css';
import '../../../src/ui/portrait-look/operations.css';

const look={id:'test-look',revision:'v1'};
const camera:Difference={id:'test-camera',suggestionId:'test-camera',group:'camera',source:'selection',
  owner:'camera_variation',effectiveKey:'camera',name:'画幅比例',kind:'replace',target:'frame',state:'available',
  before:{display:'方幅',digest:'before'},after:{display:'3:4 竖幅',digest:'after'},
  beforeOrigin:{kind:'draft'},afterOrigin:{kind:'look',look}};
const ratio:Difference={...camera,id:'test-ratio',effectiveKey:'task.ratio',source:'derived',name:'实际任务画幅',
  before:{display:'1:1',digest:'one'},after:{display:'3:4',digest:'vertical'}};
const color:Difference={...camera,id:'test-color',group:'color',source:'selection',owner:'photographic_color',
  effectiveKey:'color',name:'主导色相',kind:'add',before:null,after:{display:'玫瑰粉',digest:'pink'}};
const fullRows=confirmationRows({differences:[camera,ratio,color],picked:[camera.id],confirmationIds:[camera.id,ratio.id]})!;
const sample:Receipt={id:'sample-1',requestId:'sample-request-1',creationKey:'sample-draft',
  shot:{id:'test-shot',revision:'v1'},card:{id:'test-card',revision:'v1'},look,lookTitle:'展陈测试风格',subject:'演示人物',
  action:'apply',mode:'full',atRevision:'draft/v2',writes:fullRows.map(difference=>({difference,generation:'1'})),
  previewDigest:'sample-digest',canUndo:true};
const other:Receipt={...sample,id:'sample-2',requestId:'sample-request-2',lookTitle:'测试色彩方案',
  mode:'short',atRevision:'draft/v3',writes:[{difference:color,generation:'2'}],canUndo:false,
  undoReason:{code:'UNDO_SUPERSEDED',message:'下游操作已更新这一组参数。',keys:['color']}};
const queued:LookNotice={action:'undo',state:'unknown',requestId:'sample-request-4',message:'正在等待权威结果。',
  creationLabel:'原始演示创作',lookTitle:'测试色彩方案'};
const expired:LookNotice={...queued,action:'apply',state:'expired',requestId:'sample-request-5',message:'创作条件已更新。'};
const signals:string[]=[];
Object.assign(window,{fe05Signals:signals});

function Fixture() {
  const [selection,setSelection]=useState<'apply'|Receipt>();
  const [disabled,setDisabled]=useState(false);
  const [notice,setNotice]=useState(queued);
  const [working,setWorking]=useState(false);
  const heading=useRef<HTMLHeadingElement>(null);
  const confirmation=selection==='apply'?fullRows:selection?.writes.map(row=>row.difference)??[];
  return <main className="pl" style={{maxWidth:620,margin:'20px auto',padding:'0 14px'}}>
    <h2 ref={heading} tabIndex={-1}>FE05 展示组件样本</h2>
    <p>静态样本 · 无后台连接。按钮只记录测试交互。</p>
    <div className="pl-actions">
      <button type="button" onClick={()=>setSelection('apply')}>打开确认样本</button>
      <button type="button" onClick={()=>{setDisabled(true);setSelection('apply');}}>打开过期样本</button>
      <button type="button" onClick={()=>setNotice(expired)}>显示过期反馈</button>
      <button type="button" onClick={()=>setWorking(!working)}>切换操作互斥</button>
    </div>
    <LookOperationNotice notice={notice} onCheck={()=>signals.push('check:'+notice.requestId)} onRefresh={()=>signals.push('refresh')}/>
    <LookReceiptHistory receipts={[sample,other]} pending={working} onUndo={setSelection}/>
    {selection&&<LookConfirmationDialog action={selection==='apply'?'apply':'undo'}
      description={selection==='apply'?'演示人物 · 展陈测试风格 · 完整正文':'演示人物 · 回执 '+selection.id} rows={confirmation}
      blockedReason={disabled?'确认依据已过期，请刷新预览。':undefined} fallback={heading}
      onClose={()=>{setDisabled(false);setSelection(undefined);}}
      onSubmit={()=>{signals.push(selection==='apply'?'apply':'undo:'+selection.id);setSelection(undefined);}}/>}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Fixture/>);
