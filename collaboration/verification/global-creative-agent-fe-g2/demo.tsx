import '../../../src/ui/global-creative-agent/global-creative-agent.css';
import {useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createG2Fixture} from '../global-agent-g2-host/fixture';
import {createAgentSession,readonlyAgentReader,type AgentScope} from '../../../src/background/global-agent';
import {lookDraftId,type Ledger} from '../../../src/background/look-draft';
import {compileOwner} from '../../../src/background/look-owners';
import {Store} from '../../../src/background/store';
import {DEFAULT_TEMPLATES} from '../../../src/shared/defaults';
import {fromPreset} from '../../../src/shared/configurator';
import {photographyLibraries,type SavedParameters} from '../../../src/shared/parameter-catalog';
import {applyColors} from '../../../src/shared/color/mapping';
import {palette,swatch} from '../../../src/shared/color/color';
import type {PlanApproval} from '../../../src/shared/global-agent-g2';
import {CreativeAgentPanel} from '../../../src/ui/global-creative-agent/CreativeAgentPanel';
import {createCreativeAgentPort} from '../../../src/ui/global-creative-agent/adapter';
import type {PlanTransactionPort} from '../../../src/ui/global-creative-agent/PlanTransactionReview';
import '../global-creative-agent-fe-g1/fixture.css';
import './fixture.css';

const modes=new URLSearchParams(location.search);
const scenario=modes.get('case')??'ordinary';
const reverseId='g2-original-reverse-fixture';
const originalReverseText='手写反推正文，完整保留。';
const meta=<T,>(store:Store,id:string)=>store.get('meta',id).then(row=>row?.value as T);
const readEditor=(store:Store,id:string)=>meta<SavedParameters>(store,'parameter-library:'+id);

async function editFromPeer(store:Store,text:string){
  await store.mutate('meta',lookDraftId,current=>{
    const value=current!.value as Ledger;
    return {...current!,value:{...value,revision:value.revision+1,draft:{...value.draft,prompt:text}}};
  });
}

async function startFixture(){
  const fixture=await createG2Fixture();
  const {store,plan}=fixture;
  const reverse=DEFAULT_TEMPLATES.find(template=>template.kind==='reverse')!;
  await store.put('templates',{...reverse,id:reverseId,instruction:originalReverseText});
  if(scenario==='locked'){
    const row=await readEditor(store,'camera_variation');
    await store.put('meta',{id:'parameter-library:'+row.id,value:{...row,config:{...row.config,lockedVariables:['aspect_ratio']}}});
  }
  if(scenario==='missing')plan.edits=[...plan.edits,{id:'skin',owner:'skin_surface',field:'texture',optionId:'TX03'}];
  if(scenario==='light'){
    const owner='lighting',lib=photographyLibraries[owner];
    const choice=fromPreset(lib.presets.find(preset=>(preset.layers?.length??0)>=2)!);
    const [a,b]=choice.layers!;
    a.instanceId='lamp-A';b.instanceId='lamp-B';
    a.enabled=b.enabled=true;
    a.custom_values.LR=b.custom_values.LR='同名补光';
    choice.layers=[a,b];
    const paletteFixture=palette([swatch('#3162C4')]);
    const colored=applyColors(lib,choice,[],paletteFixture,{'lamp-A':paletteFixture.colors[0].id});
    const active=structuredClone(colored);
    active.layers!.reverse();
    const row=await readEditor(store,owner),ledger=await meta<Ledger>(store,lookDraftId);
    const block=compileOwner({lib,locks:['LC']},active,false).block;
    await store.write([
      {table:'meta',value:{id:'parameter-library:'+owner,value:{...row,config:{...row.config,choice:colored,lockedVariables:['LC']}}}},
      {table:'meta',value:{id:lookDraftId,value:{...ledger,draft:{...ledger.draft,inputs:{...ledger.draft.inputs,parameters:[block]}}}}},
    ]);
    plan.edits=[plan.edits[0],{id:'hardness',owner,field:'LH',instanceId:'lamp-A',optionId:'LH05'}];
  }
  if(scenario==='semantics'){
    const lib=photographyLibraries.camera_variation,ledger=await meta<Ledger>(store,lookDraftId);
    const choice={selections:{distance:['D09'],shot_size:['S11'],focal_length:['F10']},custom_values:{}};
    const block=compileOwner({lib,locks:[]},choice,false).block;
    await store.put('meta',{id:lookDraftId,value:{...ledger,draft:{...ledger.draft,prompt:'右手持扇，同时双手插兜。',
      inputs:{...ledger.draft.inputs,parameters:[block]}}}});
    plan.edits=[{id:'wide',owner:'camera_variation',field:'focal_length',optionId:'F01'}];
  }
  return fixture;
}

type Fixture=Awaited<ReturnType<typeof startFixture>>;

async function snapshot(store:Store){
  const [ledger,camera,light,reverse,jobRows]=await Promise.all([
    meta<Ledger>(store,lookDraftId),readEditor(store,'camera_variation'),readEditor(store,'lighting'),
    store.get('templates',reverseId),store.all('jobs'),
  ]);
  const layers=(rows:typeof light.config.choice.layers)=>rows?.map(layer=>({id:layer.instanceId,rgb:layer.custom_values.rgb,
    target:layer.colors?.rgb?.target_id,hardness:layer.selections.LH}));
  return {
    draftRevision:ledger.revision,prompt:ledger.draft.prompt,ratio:ledger.prefs.quick.ratio,reverseMode:ledger.prefs.reverseMode??'legacy',
    reverseDefault:ledger.prefs.quick.reverseTemplateId,reverseText:reverse?.instruction,
    cameraVersion:camera.version,cameraRatio:camera.config.choice.selections.aspect_ratio??[],
    lightingVersion:light.version,contrast:light.config.choice.selections.CR??[],
    layers:layers(light.config.choice.layers),
    activeLayers:layers(ledger.draft.inputs?.parameters?.find(block=>block.id==='lighting')?.lookChoice?.layers),
    draftOwners:ledger.draft.inputs?.parameters?.map(block=>block.id)??[],jobs:jobRows.length,
  };
}

function abortOneWrite(db:IDBDatabase){
  const original=db.transaction;
  let reached=false;
  db.transaction=function(...args:Parameters<IDBDatabase['transaction']>){
    const opened=original.apply(db,args);
    if(args[1]!=='readwrite')return opened;
    const objectStore=opened.objectStore.bind(opened);
    opened.objectStore=(name)=>{
      const store=objectStore(name),put=store.put.bind(store);
      store.put=(...values)=>{
        const request=put(...values);
        if(!reached)request.addEventListener('success',()=>{if(!reached){reached=true;opened.abort();}},{once:true});
        return request;
      };
      return store;
    };
    return opened;
  };
  return ()=>{db.transaction=original;return reached;};
}

function Demo({fixture,initial}:{fixture:Fixture;initial:Awaited<ReturnType<typeof snapshot>>}){
  const {store,db,auth,plan,approve}=fixture;
  const [data,setData]=useState(initial);
  const [connected,setConnected]=useState(true);
  const [count,setCount]=useState({attempts:0,checks:0,aborted:false,replayed:false});
  const last=useRef<PlanApproval|undefined>(undefined);
  const [tx]=useState(fixture.host);
  const [session]=useState(()=>{
    const scope:AgentScope={
      sessionId:auth.sessionId,workspaceId:auth.workspaceId,revision:auth.scopeRevision,expiresAt:5000,
      owners:auth.owners,shotIds:[],assets:{selected:[],catalogue:false,syntheticExport:[]},
      jobIds:[],history:[],plan:auth.plan,
    };
    return createAgentSession(readonlyAgentReader(db),()=>scope,undefined,()=>100);
  });
  async function refresh(){setData(await snapshot(store));}
  const port:PlanTransactionPort={
    preview:(target,excluded)=>tx.preview(target,excluded),
    async confirm(approval){
      last.current=approval;
      setCount(old=>({...old,attempts:old.attempts+1}));
      const restore=scenario==='abort'?abortOneWrite(db):undefined;
      approve(approval);
      try{
        const result=await tx.apply(approval);
        if(scenario==='lost'&&result.ok)throw Error('Synthetic delivery drops a completed receipt');
        return result;
      }finally{
        approve(undefined);
        if(restore?.()){
          setCount(old=>({...old,aborted:true}));
        }
        await refresh();
      }
    },
    check(operationId){
      setCount(old=>({...old,checks:old.checks+1}));
      return tx.check(operationId);
    },
  };
  async function replayOriginal(){
    if(!last.current)return;
    approve(last.current);
    try{
      const result=await tx.apply(last.current);
      if(result.ok&&result.value.operationId===last.current.operationId)setCount(old=>({...old,replayed:true}));
    }
    finally{approve(undefined);await refresh();}
  }
  return <>
    <header><p>映作 · G2 隔离事务</p><h1>全局创作会话</h1></header>
    <main className="ga-fixture-grid">
      <section className="ga-fixture-host" aria-label="合成工作台读回">
        <h2>合成工作台读回</h2>
        <p>资料库 {db.name}</p>
        <div className="fixture-actions">
          <button type="button" onClick={()=>setConnected(!connected)}>{connected?'断开合成会话':'重连合成会话'}</button>
          <button type="button" onClick={()=>void refresh()}>读回工作台</button>
          <button type="button" disabled={!count.attempts} onClick={()=>void replayOriginal()}>验证原号幂等（测试）</button>
        </div>
        <p id="fixture-counts">确认调用 {count.attempts} · 查询原号 {count.checks} · 事务中途回滚探针 {count.aborted?'已注入':'否'} · 原号重复返回 {count.replayed?'是':'否'}</p>
        <pre id="fixture-snapshot">{JSON.stringify(data,null,2)}</pre>
        <span id="fixture-db" hidden>{db.name}</span>
      </section>
      <CreativeAgentPanel session={{sessionId:auth.sessionId,scopeRevision:auth.scopeRevision,connected,
        scopeLabel:'仅合成工作台'}} port={createCreativeAgentPort(session,undefined,undefined,auth.plan)}
        transaction={{plan,port}}/>
    </main>
  </>;
}

function Peer({name}:{name:string}){
  const [text,setText]=useState('第二窗口保存的最新手写正文。');
  const [saved,setSaved]=useState(false);
  const [store]=useState(()=>new Store(name));
  return <main className="ga-fixture-host"><h1>另一合成工作台</h1>
    <label htmlFor="peer-draft">手写草稿</label><textarea id="peer-draft" value={text} onChange={event=>setText(event.target.value)}/>
    <button type="button" onClick={()=>void editFromPeer(store,text).then(()=>setSaved(true))}>保存另一窗口草稿</button>
    {saved&&<p role="status">新草稿已保存</p>}
  </main>;
}
const root=createRoot(document.getElementById('root')!);
const peer=modes.get('peer');
if(peer?.startsWith('global-agent-g2-fixture-'))root.render(<Peer name={peer}/>);
else void startFixture().then(async fixture=>root.render(<Demo fixture={fixture} initial={await snapshot(fixture.store)}/>))
  .catch(error=>{root.render(<p>合成资料初始化失败。</p>);console.error(error);});
