import '../../../src/ui/global-creative-agent/global-creative-agent.css';
import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createAgentSession,readonlyAgentReader} from '../../../src/background/global-agent';
import {createG3Fixture} from '../../../src/background/global-agent-g3-fixture';
import type {TaskGrant,TaskScope} from '../../../src/shared/global-agent-g3';
import {CreativeAgentPanel} from '../../../src/ui/global-creative-agent/CreativeAgentPanel';
import {createCreativeAgentPort} from '../../../src/ui/global-creative-agent/adapter';
import {LocalCreativeTask,type TaskAvailability} from '../../../src/ui/global-creative-agent/LocalCreativeTask';
import {professionalNineShotCase} from './professional';
import '../global-creative-agent-fe-g1/fixture.css';
import './fixture.css';

const scenario=new URLSearchParams(location.search).get('case')??'nine';
type Fixture=Awaited<ReturnType<typeof createG3Fixture>>;

async function startFixture(){
  const count=scenario==='nine'?professionalNineShotCase.shots.length:scenario==='cancel'?2:1;
  const fixture=await createG3Fixture({count,unitCost:scenario==='no-quote'?null:3});
  if(scenario==='unknown-job'||scenario==='lost-start')fixture.setOutcome('shot-01','unknown');
  if(scenario==='failed'||scenario==='retry')fixture.setOutcome('shot-01','failed');
  if(scenario==='cancel'){
    fixture.setOutcome('shot-01','pending');
    fixture.setOutcome('shot-02','cancel-unknown');
  }
  return fixture;
}
async function measurements(fixture:Fixture){
  const [jobs,creations,card,image]=await Promise.all([fixture.db.all('jobs'),fixture.db.all('creations'),
    fixture.db.get('cards',fixture.cardId),fixture.db.get('images',fixture.inputAssetId)]);
  if(!card||!image)throw Error('合成原始资料缺失');
  return {
    jobs:jobs.map(job=>({id:job.id,status:job.status,nativeId:job.nativeId,
      shotId:job.snapshot.storyboard?.shot.id,focus:job.snapshot.storyboard?.shot.focus,
      originalIdentityRevision:job.snapshot.identity?.versionId,ratio:job.snapshot.ratio,
      count:job.snapshot.count,resultIds:job.resultIds})),
    creations:creations.map(item=>({assetId:item.assetId,jobId:item.jobId,shotId:item.snapshot.storyboard?.shot.id})),
    submits:fixture.events.filter(event=>event.kind==='submit').map(event=>({nativeId:event.nativeId,
      shotId:event.shotId,ratio:event.ratio,refCount:event.referenceKeys?.length,role:event.images?.[0]?.role})),
    queries:fixture.events.filter(event=>event.kind==='query'&&event.explicitQuery).map(event=>event.nativeId),
    cancels:fixture.events.filter(event=>event.kind==='cancel').map(event=>event.nativeId),
    cardVersion:card.activeVersionId,cardReferences:card.referenceAssetIds,cardSources:card.sourceIds,
    originalBytes:[...new Uint8Array(await image.blob.arrayBuffer())],
  };
}

function Demo({fixture,initial,db}:{fixture:Fixture;initial:Awaited<ReturnType<typeof measurements>>;db:IDBDatabase}){
  const [data,setData]=useState(initial);
  const [scope,setScope]=useState(fixture.scope);
  const [connected,setConnected]=useState(true);
  const [starts,setStarts]=useState(0);
  const [authorityNote,setAuthorityNote]=useState('');
  const plan={id:'fixture-pink-nine',revision:1};
  const refresh=async()=>setData(await measurements(fixture));
  const agent=createAgentSession(readonlyAgentReader(db),()=>({
    sessionId:scope.sessionId,workspaceId:scope.workspaceId,revision:scope.revision,expiresAt:Date.now()+60000,
    owners:[],shotIds:[],assets:{selected:[],catalogue:false,syntheticExport:[]},jobIds:[],history:[],plan,
  }));
  const task:TaskAvailability=scenario==='web'
    ?{kind:'text-only',plan,reason:'网页能力夹具仅支持文本建议，工具或任务执行未映射。原通道保持。'}
    :{kind:'local',plan,host:fixture.host,
      proposedGrant(prepared){
        const extra=scenario==='retry'?1:0,max=prepared.shots.length+extra;
        return {taskId:prepared.taskId,scope:prepared.scope,plan:prepared.plan,channel:prepared.channel,
          assets:prepared.assetRefs,unit:prepared.unit,maxOutputs:max,maxAttempts:max,
          ...(extra?{maxExtraOutputs:extra}:{}),
          costCeiling:scenario==='budget'?prepared.unitCost-1:prepared.unitCost*max,
          expiresAt:Date.now()+600000,actions:extra?['generate','review','retry']:['generate','review']};
      },
      async confirm(grant:TaskGrant){
        // Only reached by the isolated trusted confirm action, never parser output.
        fixture.approve(grant);
        setStarts(count=>count+1);
        const result=await fixture.host.start(grant.taskId);
        if(scenario==='lost-start'&&result.ok)throw Error('Synthetic interruption after durable start');
        return result;
      }};
  function changeScope(revision:number){
    const next:TaskScope={...fixture.scope,revision};
    fixture.setScope(next);setScope(next);
  }
  function resolve(shotId:string,terminal:'done'|'cancelled'){
    const id=fixture.events.find(event=>event.kind==='submit'&&event.shotId===shotId)?.nativeId;
    if(id)fixture.resolveOriginal(id,terminal);
  }
  return <>
    <header><p>映作 · G3 本地任务</p><h1>全局创作会话</h1></header>
    <main className="ga-fixture-grid">
      <section className="ga-fixture-host" aria-label="合成工作台读回">
        <h2>合成工作台读回</h2>
        <p>{professionalNineShotCase.description}</p>
        <div className="fixture-actions">
          <button type="button" onClick={()=>setConnected(!connected)}>{connected?'断开合成会话':'重连合成会话'}</button>
          <button type="button" onClick={()=>void refresh()}>读回隔离夹具</button>
          {(scenario==='unknown-job'||scenario==='lost-start')&&<button type="button" onClick={()=>resolve('shot-01','done')}>原通道确认第一镜完成</button>}
          {scenario==='cancel'&&<button type="button" onClick={()=>resolve('shot-02','cancelled')}>原通道确认第二镜取消</button>}
          {scenario==='retry'&&<button type="button" onClick={()=>fixture.setOutcome('shot-01','done')}>设定后续合成输出</button>}
          {scenario==='scope'&&<button type="button" onClick={()=>{fixture.revoke();changeScope(scope.revision+1);setAuthorityNote('已撤销原授权');}}>撤销合成范围</button>}
        </div>
        <p id="fixture-starts">可信确认调用 {starts}</p>
        <p id="fixture-authority">{authorityNote}</p>
        <details><summary>隔离验收记录</summary><pre id="fixture-data">{JSON.stringify(data,null,2)}</pre></details>
      </section>
      <CreativeAgentPanel session={{sessionId:scope.sessionId,scopeRevision:scope.revision,connected,scopeLabel:'仅合成资料'}}
        port={createCreativeAgentPort(agent,undefined,undefined,undefined,plan)}
        task={{plan,render:(offered,session)=><LocalCreativeTask task={task} offered={offered} session={session}/>}}/>
    </main>
  </>;
}

const root=createRoot(document.getElementById('root')!);
void startFixture().then(async fixture=>{
  const db=await fixture.db.open();
  root.render(<Demo fixture={fixture} db={db} initial={await measurements(fixture)}/>);
}).catch(error=>{root.render(<p>合成资料初始化失败。</p>);console.error(error);});
