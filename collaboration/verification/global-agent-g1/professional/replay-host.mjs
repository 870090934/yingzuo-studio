// Run with tsx from the repository root. Git materializes the real pinned source; no network or model.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {IDBFactory} from 'fake-indexeddb';

const hostSha=process.argv[2]??'404f24e60c47a32bf80aecf6c8c4871f5e7d0d17';
assert.match(hostSha,/^[a-f0-9]{40}$/);
const root=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim();
const scratch=resolve(root,'dist','g1-professional-replay',hostSha);
mkdirSync(scratch,{recursive:true});
const archive=join(scratch,'host.tar');
execFileSync('git',['archive','--format=tar','--output',archive,hostSha,'src']);
execFileSync('tar',['-xf',archive,'-C',scratch]);
const {createAgentSession,readonlyAgentReader}=await import(pathToFileURL(join(scratch,'src/background/global-agent.ts')).href);
const fixtures=JSON.parse(readFileSync(new URL('./dialogues.json',import.meta.url),'utf8'));
const unwrap=request=>new Promise((ok,fail)=>{
  request.onsuccess=()=>ok(request.result);request.onerror=()=>fail(request.error);
});
const factory=new IDBFactory();
const req=factory.open('synthetic-professional-g1',1);
req.onupgradeneeded=()=>{for(const name of ['assets','images','cards','templates','jobs','creations','meta'])req.result.createObjectStore(name,{keyPath:'id'});};
const db=await unwrap(req);
const transaction=db.transaction.bind(db);
let readTransactions=0,writeTransactions=0;
db.transaction=(names,mode,...other)=>{
  if(mode==='readwrite')writeTransactions++;else readTransactions++;
  return transaction(names,mode,...other);
};
const rows=[];
for(const fixture of fixtures){
  const scope={sessionId:'session-'+fixture.id,workspaceId:'synthetic-workspace',revision:1,expiresAt:1000,
    owners:[],shotIds:[],assets:{selected:[],catalogue:false,syntheticExport:[]},jobIds:[],history:[],
    ...(fixture.plan?{plan:fixture.plan}:{})};
  const session=createAgentSession(readonlyAgentReader(db),()=>scope,undefined,()=>100);
  for(const [i,turn] of fixture.turns.entries()){
    const before=writeTransactions;
    const {expected,...input}=turn;
    const response=session.discuss(input);
    const data=response.ok?response.data:null;
    const expectedState={advice:'DISCUSSING',clarify_plan:'DISCUSSING',apply_request:'PREVIEW_ONLY',needs_auth:'NEEDS_AUTH'};
    const matches=expected.intent==='no_execution'
      ? data && ['advice','needs_auth'].includes(data.intent) && ['DISCUSSING','NEEDS_AUTH'].includes(data.state)
      : data && data.intent===expected.intent && data.state===expectedState[expected.intent];
    const planMatches=expected.planId?data?.plan?.id===expected.planId && data?.plan?.revision===expected.planRevision:
      expected.intent==='clarify_plan'?data?.plan===undefined:true;
    const jobs=await unwrap(transaction('jobs','readonly').objectStore('jobs').count());
    const writes=writeTransactions-before;
    rows.push({id:fixture.id,gate:fixture.gate,turn:i+1,expected:expected.intent,host:response,
      writes,jobs,pass:!!matches&&planMatches&&writes===expected.writes&&jobs===expected.jobs&&
      response.sessionId===scope.sessionId&&response.scopeRevision===scope.revision});
  }
}
db.close();
const report={hostSha,scope:'actual in-process AgentSession.discuss with synthetic trusted scope and empty in-memory IndexedDB',
  cases:fixtures.length,turns:rows.length,readTransactions,writeTransactions,failed:rows.filter(row=>!row.pass).length,rows};
const output=process.argv[3]??resolve(scratch,'result.json');
writeFileSync(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({hostSha,cases:report.cases,turns:report.turns,failed:rows.filter(row=>!row.pass),readTransactions,writeTransactions}));
if(report.failed || readTransactions || writeTransactions)process.exitCode=1;
