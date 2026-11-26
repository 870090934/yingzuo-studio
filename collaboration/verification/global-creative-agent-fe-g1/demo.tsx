import '../../../src/ui/global-creative-agent/global-creative-agent.css';
import {createRoot} from 'react-dom/client';
import {useRef,useState} from 'react';
import {IDBFactory} from 'fake-indexeddb';
import {createAgentSession,readonlyAgentReader,type AgentScope} from '../../../src/background/global-agent';
import {syntheticTurn} from '../../../src/background/global-agent-synthetic';
import type {AssetMeta} from '../../../src/shared/types';
import {CreativeAgentPanel} from '../../../src/ui/global-creative-agent/CreativeAgentPanel';
import type {AssetSearchTarget} from '../../../src/ui/global-creative-agent/view';
import {createCreativeAgentPort,type SyntheticPlan} from '../../../src/ui/global-creative-agent/adapter';
import './fixture.css';

const firstDraft='保留同一人物与服装的手写要求。';
const initialScope:AgentScope={
  sessionId:'local-g1',workspaceId:'synthetic-workspace',revision:1,expiresAt:Date.now()+3600000,
  owners:['camera_variation','image_quality','lighting'],shotIds:['AR01-S01'],
  assets:{selected:['asset-a'],catalogue:false,syntheticExport:[]},cardIds:['card-a','card-b'],jobIds:[],history:[],
  plan:{id:'AR01-S01',revision:1},
};
const proposal:SyntheticPlan['presentation']={
  id:'AR01-S01',
  title:'雨夜便利店 · 整套合成差异',
  notes:['保持人物、服装与原手写正文。灯位缺少已核实映射，保留为手动建议。'],
  rows:[
    {id:'focal',owner:'镜头',label:'焦距',before:'未指定',after:'35mm 人文镜头（F08）',target:'AR01-S01',source:'#80 F03-01'},
    {id:'highlight',owner:'画质',label:'高光表现',before:'沿用默认',after:'数码高光截断（HI05）',target:'AR01-S01',source:'#80 F03-01'},
    {id:'rgb',owner:'光影',label:'已锁定主灯 RGB',before:'#3162C4',after:'#3162C4',status:'锁定，保留原值',target:'synthetic-light-A',source:'#86 M13'},
  ],
};

function openDatabase():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const opening=new IDBFactory().open('creative-agent-g1-synthetic',1);
    opening.onupgradeneeded=()=>{
      const db=opening.result;
      for(const name of ['assets','cards','meta','jobs','creations'])db.createObjectStore(name,{keyPath:'id'});
      const assets=opening.transaction!.objectStore('assets');
      const seed=(id:string,name:string,kind:AssetMeta['kind'],deletedAt?:number)=>{
        assets.put({id,name,kind,tags:['棚拍'],createdAt:1,width:10,height:10,size:1,deletedAt});
      };
      seed('asset-a','棚拍同名','source');
      seed('asset-b','棚拍同名','result');
      seed('deleted-test','棚拍回收站','source',42);
      const cards=opening.transaction!.objectStore('cards');
      cards.put({id:'card-a',name:'棚拍同名',updatedAt:10,tags:['棚拍'],activeVersionId:'card-a-v1'});
      cards.put({id:'card-b',name:'棚拍同名',updatedAt:20,tags:['棚拍'],activeVersionId:'card-b-v2'});
      cards.put({id:'card-hidden',name:'棚拍未授权',updatedAt:30,tags:['棚拍']});
    };
    opening.onsuccess=()=>resolve(opening.result);
    opening.onerror=()=>reject(opening.error);
  });
}

function Demo({db}:{db:IDBDatabase}){
  const scope=useRef(initialScope);
  const [version,setVersion]=useState(scope.current.revision);
  const [connected,setConnected]=useState(false);
  const [draft,setDraft]=useState(firstDraft);
  const [metrics,setMetrics]=useState({reads:0,writes:0,turns:0});
  const delay=useRef(false);
  const [session]=useState(()=>{
    const base=db.transaction.bind(db);
    db.transaction=(...args:Parameters<IDBDatabase['transaction']>)=>{
      const key=!args[1]||args[1]==='readonly'?'reads':'writes';
      setMetrics(old=>({...old,[key]:old[key]+1}));
      return base(...args);
    };
    return createAgentSession(readonlyAgentReader(db),()=>scope.current);
  });
  function revise(catalogue:boolean,revision=scope.current.plan!.revision){
    scope.current={...scope.current,revision:scope.current.revision+1,
      assets:{...scope.current.assets,catalogue},plan:{...scope.current.plan!,revision}};
    setVersion(scope.current.revision);
  }
  const adapter=createCreativeAgentPort(session,{sessionId:scope.current.sessionId,scopeRevision:version,
    ref:{id:proposal.id,revision:1},presentation:proposal},async input=>{
      const result=await syntheticTurn(session,input);
      return result.ok?{...result,data:result.data.decision}:result;
    });
  async function possiblyDelay<T>(result:Promise<T>){
    const hold=delay.current;
    delay.current=false;
    if(hold)await new Promise(resolve=>setTimeout(resolve,950));
    return result;
  }
  const port={...adapter,
    discuss:(text:string)=>{
      setMetrics(old=>({...old,turns:old.turns+1}));
      return possiblyDelay(adapter.discuss(text));
    },
    searchAssets:(target:AssetSearchTarget,query:string,page?:number)=>possiblyDelay(adapter.searchAssets(target,query,page)),
  };
  return <>
    <header><p>映作 · G1 本地工程验证</p><h1>全局创作会话</h1></header>
    <main className="ga-fixture-grid">
      <section className="ga-fixture-host" aria-label="合成工作台">
        <h2>合成工作台</h2>
        <label htmlFor="original-draft">原草稿</label>
        <textarea id="original-draft" rows={3} value={draft} onChange={event=>setDraft(event.target.value)}/>
        <p>原参考仍为 1 项。示意工作台与创作会话相互独立。</p>
        <details>
          <summary>离线夹具控制</summary>
          <div className="fixture-actions">
            <button type="button" onClick={()=>setConnected(!connected)}>{connected?'断开合成会话':'连接合成会话'}</button>
            <button type="button" onClick={()=>revise(!scope.current.assets.catalogue)}>
              {scope.current.assets.catalogue?'撤销目录权限':'授权目录元数据'}
            </button>
            <button type="button" onClick={()=>{delay.current=true;}}>延迟下次结果</button>
            <button type="button" onClick={()=>revise(scope.current.assets.catalogue,2)}>切到无差异映射的修订</button>
          </div>
          <p>范围修订 {version}</p>
          <p id="fixture-metrics">只读事务 {metrics.reads} · 写事务 {metrics.writes} · 对话 {metrics.turns}</p>
        </details>
      </section>
      <CreativeAgentPanel session={{sessionId:scope.current.sessionId,scopeRevision:version,connected,
        scopeLabel:scope.current.assets.catalogue?'已授权合成目录元数据':'仅合成工作台已选元数据'}} port={port}/>
    </main>
  </>;
}

const root=createRoot(document.getElementById('root')!);
void openDatabase().then(db=>root.render(<Demo db={db}/>)).catch(()=>root.render(<p>合成资料初始化失败。</p>));
