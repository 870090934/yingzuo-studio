import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import 'fake-indexeddb/auto';
import {createInstalledAgent} from '../../../src/background/installed-agent.ts';
import {createG2Fixture} from '../global-agent-g2-host/fixture.ts';
import {DEFAULT_TEMPLATES} from '../../../src/shared/defaults.ts';
import {photographyLibraries} from '../../../src/shared/parameter-catalog.ts';
import {createCodexConsult} from '../../../src/background/codex-consult.ts';
import {consultText} from '../../../native/consult.ts';
import {validateRequest} from '../../../native/protocol.ts';
import {directorProfessionalContract as pack,buildDirectorAdvisoryInstructions as instructions} from '../../../src/shared/global-agent-professional/professional-contract.ts';
import rolePackage from '../../../src/shared/global-agent-professional/role-package.json' with {type:'json'};

const [builtin]=rolePackage.roles;
const {store}=await createG2Fixture();
const extension='abcdefghijklmnopabcdefghijklmnop';
globalThis.chrome={runtime:{id:extension}};
const sender={id:extension,url:'chrome-extension://'+extension+'/index.html',frameId:0,documentId:'synthetic',tab:{id:1,windowId:1}};
const model='gpt-6.2-sol';
const schema=pack.roleOutputSchema;
const frames=[];
const report={workflows:[],readTools:[],legacy:{},regionalLookup:null};
const hash=s=>createHash('sha256').update(s).digest('hex');
let reply={status:'advice',advice:'分别核对本镜目的、作用区域和实际证据。',observations:[],suggestions:[],unknowns:['无图']};

// The connection is the only model substitute. Capture actual Native thread/start and turn/start arguments.
async function capture(text, bound, workflow) {
  const recorded={};
  const connect=async cwd=>{
    const client={onEvent(){},onFailure(){},async close(){},async rpc(method,params){
      if(method==='account/read')return {account:{type:'chatgpt'}};
      if(method==='thread/start'){
        recorded.thread=params;
        return {thread:{id:'offline',ephemeral:true,path:null},cwd,model:bound??model,modelProvider:'openai',
          approvalPolicy:'never',sandbox:{type:'readOnly',networkAccess:false},runtimeWorkspaceRoots:[],instructionSources:[]};
      }
      assert.equal(method,'turn/start');recorded.turn=params;
      const output=workflow?JSON.stringify(reply):'本地合成纯文字答复';
      client.onEvent({method:'item/completed',params:{threadId:'offline',turnId:'once',item:{type:'agentMessage',phase:'final_answer',text:output}}});
      client.onEvent({method:'turn/completed',params:{threadId:'offline',turn:{id:'once',status:'completed'}}});
      return {turn:{id:'once'}};
    }};
    return client;
  };
  const result=await consultText(text,undefined,AbortSignal.timeout(3000),connect,bound,workflow);
  frames.push(recorded);
  return result.text;
}
const bridge={
  async probeReasoning(m){validateRequest({op:'director.probe',id:'probe',model:m});await capture(null,m);return true;},
  async probeExecution(){throw Error('本轮未申请图像执行');},
  async ask(m,text){validateRequest({op:'director.ask',id:'plain',model:m,text});return capture(text,m);},
  async advice(m,text,workflow){
    validateRequest({op:'director.advice',id:'advice',model:m,text,workflow});
    return JSON.parse(await capture(text,m,workflow));
  }
};
try {
  const template={...DEFAULT_TEMPLATES[0],id:'synthetic-plan',name:'摄影组合',kind:'generation',version:1,
    photography:{schema:1,modules:[{id:'lighting',libraryVersion:photographyLibraries.lighting.version,preset:'',
      choice:{selections:{CR:['CR03']},custom_values:{}}}]}};
  await store.put('templates',template);
  const host=createInstalledAgent(store,undefined,bridge);
  const call=(op,fields={})=>host.handle({op,...fields},sender);
  const open=()=>call('agent.open',{planId:template.id});
  let session=await open();
  const models=(op,fields={})=>call('agent.models.'+op,{sessionId:session.sessionId,...fields});
  const read=request=>call('agent.read',{sessionId:session.sessionId,request});
  const registered=await read({tool:'list_capabilities'});
  const art=await read({tool:'search_library',owner:'art_style',query:'丝印'});
  report.regionalLookup={advertised:registered.data.find(r=>r.owner==='art_style').availability,
    status:art.ok?'available':art.code,items:art.ok?art.data.items.length:0};
  const artContext=await read({tool:'read_context',owners:['art_style']});
  assert.equal(artContext.ok,false);
  report.regionalLookup.draftAccess=artContext.code;
  if(process.argv.includes('--require-art-vocabulary')){
    assert.ok(art.ok && art.data.items.some(o=>o.name.includes('丝印')));
    assert.equal(artContext.code,'DENIED');
  }
  const discovery=await models('discover');
  const local=await models('professional',{workflow:'series'});
  assert.equal(local.ok,true);assert.equal(frames.length,0);
  assert.deepEqual(local.tools,pack.tools);report.readTools=local.tools.map(t=>t.tool);
  assert.deepEqual(local.localTargets,pack.ownerTargets);
  assert.ok(local.localTargets.every(t=>t.owner!=='art_style'));
  report.initialStatus={structuredRemote:local.structuredRemote,bindings:discovery.bindings,evidence:discovery.evidence};
  assert.equal((await models('previewQuestion',{text:'未绑定的咨询',workflow:'series'})).reason,'BLOCKED_MAPPING');
  await call('agent.roles.change',{command:{action:'bindModel',key:discovery.roleKey,lane:'reasoning',model,expectedRevision:discovery.revision}});
  session=await open();
  assert.equal((await models('probe',{lane:'reasoning'})).status,'isolated-thread');
  assert.equal(frames.length,1);assert.equal(frames[0].turn,undefined);
  for(const workflow of Object.keys(pack.workflow)){
    const publicContract=await models('professional',{workflow});
    assert.equal(publicContract.instructions,instructions(workflow));
    assert.deepEqual(publicContract.outputSchema,schema);assert.deepEqual(publicContract.tools,pack.tools);
    const text='仅按当前问题给出条件性建议：'+workflow;
    const before=frames.length;
    const preview=await models('previewQuestion',{workflow,text});
    assert.equal(preview.workflow,workflow);assert.equal(preview.model,model);assert.equal(frames.length,before);
    const confirmed=await models('confirmQuestion',{token:preview.token});
    assert.deepEqual(confirmed,{ok:true,model,workflow,advice:reply});
    assert.equal((await models('confirmQuestion',{token:preview.token})).reason,'DENIED');
    assert.equal(frames.length,before+1);
    const {thread,turn}=frames.at(-1);
    assert.equal(thread.baseInstructions,publicContract.instructions);assert.equal(thread.model,model);
    assert.deepEqual(thread.dynamicTools,[]);assert.deepEqual(thread.runtimeWorkspaceRoots,[]);
    assert.deepEqual(turn.outputSchema,schema);assert.deepEqual(turn.input,[{type:'text',text}]);
    report.workflows.push({workflow,instructionsSha256:hash(thread.baseInstructions),confirmedOnce:true});
  }
  reply={...reply,observations:[{location:'面颊',finding:'影缘清楚',basis:'visible'}]};
  const invalid=await models('previewQuestion',{workflow:'review',text:'没有输入图像'});
  assert.equal((await models('confirmQuestion',{token:invalid.token})).reason,'INVALID_OUTPUT');
  const legacy=createCodexConsult({request:async(op,args)=>{
    assert.equal(op,'codex.consult');validateRequest({op,id:'legacy',...args});return {text:await capture(args.text)};
  }});
  const plain='不附图，解释主光表观面积。';
  assert.equal((await legacy({op:'codex.consult',text:plain})).text,'本地合成纯文字答复');
  const {thread,turn}=frames.at(-1);
  assert.equal(thread.baseInstructions,builtin.systemPrompt);assert.deepEqual(turn.input,[{type:'text',text:plain}]);
  assert.equal(Object.hasOwn(turn,'outputSchema'),false);
  report.legacy={instructionSha256:hash(thread.baseInstructions),explicitTextOnly:true,hasStructuredSchema:false};
  assert.deepEqual(await store.all('jobs'),[]);
  console.log(JSON.stringify({...report,noImageObservation:'INVALID_OUTPUT',jobs:0},null,2));
} finally {await store.close();}
