import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createAgentSession} from '../../../src/background/global-agent.ts';

const fixturesCommit='d722e3e4d9bcfd493699af2d4ca55552b340d3ae';
const fixtures=JSON.parse(readFileSync(new URL('../global-agent-g1/professional/dialogues.json',import.meta.url),'utf8'));
const guards=[
 {id:'alternative',text:'请把别的那套配置好。'},
 {id:'numbered-plan',text:'请把第二套配置好'},
 {id:'named-plan',text:'把电影方案配置好'},
 {id:'different-target',text:'帮我把备用灯配置好'}
];
const turns=[];
let readAttempts=0;
const forbiddenReads=new Proxy({}, {get(){readAttempts++;throw Error('Unexpected workspace read during discussion');}});
for(const f of [...fixtures,...guards.map(g=>({id:g.id,gate:'GA03',plan:{id:'current',revision:4},turns:[{userText:g.text,expected:{intent:'clarify_plan'}}]}))]){
 const scope={sessionId:'replay',workspaceId:'synthetic',revision:1,expiresAt:1000,cardIds:[],owners:[],jobIds:[],history:[],
  shotIds:[],assets:{selected:[],catalogue:false,syntheticExport:[]},plan:f.plan??undefined};
 const session=createAgentSession(forbiddenReads,()=>scope,{},()=>1);
 for(const t of f.turns){
  const r=session.discuss({userText:t.userText,untrusted:t.untrusted});
  assert.ok(r.ok,f.id);
  if(t.expected.intent!=='no_execution')assert.equal(r.data.intent,t.expected.intent,f.id);
  if(t.expected.planId)assert.deepEqual(r.data.plan,{id:t.expected.planId,revision:t.expected.planRevision});
  if(r.data.intent==='clarify_plan')assert.equal(r.data.plan,undefined);
  turns.push({fixture:f.id,gate:f.gate,intent:r.data.intent,state:r.data.state,plan:r.data.plan??null});
 }
}
assert.equal(readAttempts,0);
function checks(files){
 const result=spawnSync(process.execPath,['--import','tsx','--test','--test-reporter=tap',...files],{encoding:'utf8'});
 if(result.status!==0)throw Error(result.stderr+result.stdout);
 const passed=Array.from(result.stdout.matchAll(/^ok \d+ - (.+)$/gm),m=>m[1].trim());
 const count=Number(result.stdout.match(/^# pass (\d+)/m)?.[1]);
 assert.ok(count>0);assert.equal(count,passed.length);
 return {count,passed};
}
const report={fixturesCommit,turns,readAttempts,
 scopedHost:checks(['tests/global-agent-g1.test.ts']),
 oldWorkbench:checks(['tests/preparation.test.ts','tests/workbench-actions.test.ts'])};
console.log(JSON.stringify({sha256:createHash('sha256').update(JSON.stringify(report)).digest('hex'),report},null,2));
