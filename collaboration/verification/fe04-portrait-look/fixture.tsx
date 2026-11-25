import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import type {Context, Difference, InspectChoice, Inspection, LookSummary, Reason, Slot} from '../../../src/shared/portrait-look';
import {Modal} from '../../../src/ui/common';
import {PortraitLookReadOnly} from '../../../src/ui/portrait-look/PortraitLookReadOnly';
import type {Directory} from '../../../src/ui/portrait-look/read-only';
import '../../../src/ui/styles.css';
import '../../../src/ui/portrait-look/portrait-look.css';

const reference: Slot = {index:0,asset:{id:'selected-source',revision:'ref-1'},role:'source',purposes:['仅参考构图'],channel:'codex',available:true};
const identity: Slot = {index:1,asset:{id:'selected-person',revision:'ref-2'},role:'identity',purposes:['面部结构'],channel:'codex',available:false};
const testLook: LookSummary = {id:'test-r02',revision:'1',title:'相机与摄影色彩',category:'联调用例',description:'固定拍摄距离以及色相建议，供当前镜头比较。',referenceAssetIds:[]};
const altLook: LookSummary = {id:'test-other',revision:'1',title:'第二个风格样本',category:'样本',description:'用于校验切换后的旧回包。',referenceAssetIds:[]};
const lockReason: Reason = {code:'LOCKED', message:'当前中性色已锁定。', keys:['color.hue']};
const base = {suggestionId:'camera-option',owner:'camera_variation',target:'当前镜头',kind:'replace',state:'available',
  beforeOrigin:{kind:'draft'},afterOrigin:{kind:'look',look:{id:testLook.id,revision:testLook.revision}},
  before:{display:'1:1',digest:'current-value'},after:{display:'3:4',digest:'candidate-value'}} as const;
const rows: Difference[] = [
  {...base,id:'camera',name:'R02 取景',effectiveKey:'camera.recipe',source:'selection',group:'camera',
    before:{display:'原镜头',digest:'before'},after:{display:'R02 · 横移侧拍',digest:'after'}},
  {...base,id:'ratio',name:'任务画幅',effectiveKey:'task.ratio',source:'derived',group:'camera'},
  {...base,id:'color',owner:'photographic_color',name:'摄影色相',state:'locked',reason:lockReason,effectiveKey:'color.hue',
    source:'selection',group:'color',before:{display:'中性',digest:'neutral'},after:{display:'玫瑰色偏',digest:'rose'}},
];

let directory = makeDirectory('A','1');
let unavailable = false;
let error: string | undefined;
let deferred = false;
let failCopy = false;
let invalidate: (()=>void)|undefined;
const readLog: {kind:string;args?:unknown}[] = [];
const pending: (()=>void)[] = [];
const clipboard: string[] = [];

function makeDirectory(creationKey:string, revision:string, empty=false):Directory {
  const context:Context = {
    creationKey, workspaceId:'fixture', name:'隔离测试稿 '+creationKey, basis:creationKey+'-'+revision, draftRevision:revision,
    shot:{id:'单镜 '+creationKey,revision},person:empty?null:{
      id:'person-'+creationKey,card:{id:'card-'+creationKey,revision},displayName:'测试人物 '+creationKey,identityScope:'face-structure',
    },
    references:[reference,identity],locks:[],protections:[],owners:[],authority:'current',capabilities:['camera_variation','photographic_color'],
  };
  return {schema:1,readOnly:true,context,operations:['open','inspect'],creationKey,pending:[],capabilities:context.capabilities,
    looks:empty?[]:[{...testLook,revision},altLook],stopReason:empty?{code:'EMPTY_CATALOG',message:'当前无可用的风格目录。',keys:[]}:undefined};
}

function makeInspection(choice:InspectChoice): Inspection {
  const fallback=choice.picked.includes('color');
  const candidate=choice.picked.includes('camera') && !fallback;
  const raw=candidate?'  候选 R02  \r\n\r\n\t相机侧向移动  \n  ':'  当前正文  \r\n\r\n\t保留原描述  \n  ';
  return {
    context:directory.context,look:choice.look,mode:choice.mode,
    bodyState:unavailable?'unavailable':fallback?'fallback':candidate?'candidate':'current',
    differences:rows,suggestions:[],picked:choice.picked,
    confirmationIds:[...choice.picked,...(choice.picked.includes('camera')?['ratio']:[])],
    full:unavailable?'':raw,short:unavailable?'':'  '+(candidate?'精简 R02':'精简原稿')+'  \n',
    attachments:unavailable?[]:[reference,identity], taskRatio:unavailable?null:candidate?'3:4':'1:1',
    effective:[{effectiveKey:'task.ratio',value:{display:'1:1',digest:'saved'},origin:{kind:'draft'}}],
    previewDigest:choice.mode+'-'+choice.picked.join(','),receipts:[],
    stopReason:unavailable?{code:'REBUILD_OWNER',message:'当前模块无法编译正文。',keys:['camera.recipe']}:fallback?lockReason:undefined,
  };
}

// The real UI adapter still builds the RPC envelope. The browser harness supplies
// deterministic responses and captures the exact clipboard string before OS normalization.
Object.defineProperty(globalThis.chrome ??= {} as typeof chrome,'runtime',{configurable:true,value:{
  id:'fe04-browser-fixture',
  onMessage:{addListener(listener:(message:unknown,sender:unknown)=>void) {
    invalidate=()=>listener({portraitStudio:1,event:'changed'},{id:'fe04-browser-fixture'});
  },removeListener(){invalidate=undefined;}},
  async sendMessage(message:{op:string; schema:number; choice?:InspectChoice}) {
    readLog.push({kind:message.op,args:message});
    if (message.schema!==1) throw Error('Unexpected schema');
    if (error) return {ok:false,error};
    if (message.op==='portraitLook.open') return {ok:true,data:directory};
    if (message.op!=='portraitLook.inspect'||!message.choice) throw Error('Unexpected operation '+message.op);
    const result=makeInspection(message.choice);
    if (deferred) await new Promise<void>(resolve=>pending.push(resolve));
    return {ok:true,data:result};
  },
}});
Object.defineProperty(navigator,'clipboard',{configurable:true,value:{async writeText(text:string){
  if (failCopy) throw new Error('Clipboard unavailable');
  clipboard.push(text);
}}});

Object.assign(window,{fe04:{
  readLog,clipboard,pending,
  mutate({creation='A', revision='1', empty=false, notify=true}={}) {
    directory=makeDirectory(creation,revision,empty);
    if (notify) invalidate?.();
  },
  setUnavailable(value:boolean){unavailable=value;},
  setError(value?:string){error=value;},
  setDeferred(value:boolean){deferred=value;},
  setCopyFailure(value:boolean){failCopy=value;},
}});

function TestWorkbench() {
  const [open,setOpen]=useState(false);
  return <main style={{padding:24}}>
    <h1>FE04 浏览器功能夹具</h1>
    <p>合成测试数据 · 此页验证前端读取、显示和焦点</p>
    <button type="button" onClick={()=>setOpen(true)}>人像风格预览</button>
    {open&&<Modal title="人像风格预览" wide onClose={()=>setOpen(false)}>
      <PortraitLookReadOnly assetNames={new Map([['selected-source','构图样片'],['selected-person','人物版本资料']])}/>
    </Modal>}
  </main>;
}
createRoot(document.getElementById('root')!).render(<TestWorkbench/>);
