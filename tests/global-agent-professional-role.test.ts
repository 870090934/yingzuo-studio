import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {consultText} from '../native/consult';
import {validateRequest} from '../native/protocol';
import {changeDirectorCatalog} from '../src/background/director-profiles';
import {Store} from '../src/background/store';
import {createInstalledAgent} from '../src/background/installed-agent';
import {buildProfessionalSystemPrompt} from '../src/shared/global-agent-professional';
import config from '../src/shared/global-agent-professional/role-package.json';
import facets from '../src/shared/global-agent-professional/facets.json';
import reviews from '../src/shared/global-agent-professional/review-notes.json';
import type {InstalledAgentCalls} from '../src/shared/installed-agent';

const [director] = config.roles;

test('the built-in director is an independent versioned advisory configuration with registered knowledge', () => {
  assert.equal(config.schemaVersion, 1);
  assert.deepEqual(config.roles.map(role=>role.id), ['portrait-director']);
  assert.equal(director.version, '1.0.0');
  assert.equal(buildProfessionalSystemPrompt(), director.systemPrompt);
  assert.deepEqual(director.knowledge.facets, facets.map(f=>f.domain));
  assert.deepEqual(director.knowledge.reviewCaseIds, reviews.map(r=>r.id));
  assert.deepEqual(director.bindings.execution, {modelId:null, enabled:false});
  assert.equal(director.bindings.reasoning.modelId, null);
  assert.deepEqual(director.bindings.recipes, []);
  assert.equal(director.collaboration.delegateByDefault, false);
  assert.equal(director.permissions.automaticCalls, false);
});

test('director read bindings resolve through the installed host with the current document and separate asset grant', async () => {
  const extensionId = 'abcdefghijklmnopabcdefghijklmnop';
  Object.assign(globalThis, {chrome:{runtime:{id:extensionId}}});
  const sender = {id:extensionId, url:'chrome-extension://'+extensionId+'/index.html', documentId:'role-test',
    frameId:0, tab:{id:1,windowId:1}} as chrome.runtime.MessageSender;
  const db = new Store('professional-role-'+crypto.randomUUID());
  const host = createInstalledAgent(db);
  type Open = InstalledAgentCalls['agent.open']['result'];
  type Read = InstalledAgentCalls['agent.read']['result'];
  try {
    const opened = await host.handle({op:'agent.open'},sender) as Open;
    const read = (tool:string, extra:object={}) => host.handle({
      op:'agent.read',sessionId:opened.sessionId,request:{tool,...extra}
    },sender) as Promise<Read>;
    const discovery = await read('list_capabilities');
    assert.ok(discovery.ok && Array.isArray(discovery.data));
    const registered = discovery.data.flatMap(row => 'operations' in row ? row.operations : []);
    for (const binding of director.bindings.tools) {
      assert.equal(binding.op,'agent.read');
      if (binding.name !== 'list_capabilities') assert.ok(registered.includes(binding.name),binding.name);
    }
    assert.ok(opened.role);
    assert.equal(opened.role.id,director.id);
    assert.equal(opened.role.version,director.version);
    assert.equal(opened.role.ready,true);
    assert.deepEqual(opened.role.readTools,director.bindings.tools.map(tool=>tool.name));
    assert.deepEqual(opened.role.missingTools,[]);
    assert.equal(opened.generation,'BLOCKED_MAPPING');
    assert.equal(opened.canApply,false);
    const denial = await read('read_asset',{assetRef:{id:'unselected',revision:'1'},purpose:'inspect'});
    assert.ok(!denial.ok);
    assert.equal(denial.code,'DENIED');
    const wrongDoc = await host.handle({op:'agent.read',sessionId:opened.sessionId,
      request:{tool:'list_capabilities'}},{...sender,documentId:'a-different-page'}) as Read;
    assert.ok(!wrongDoc.ok);
    assert.equal(wrongDoc.code,'DENIED');
    assert.deepEqual(await db.all('jobs'),[]);
    assert.deepEqual(await db.all('meta'),[]);
  } finally {await db.close();}
});

test('the native text channel binds the frozen director instructions and submits only the explicit question', async () => {
  const question = '未提供样片，怎样判断窗光方向？';
  const profile = {name:'系列服装核对',brief:'仅本地简报标记 D-01，逐镜保留主体左胸胸针。',facets:['服装配饰','分镜']};
  const db = new Store('professional-native-boundary-'+crypto.randomUUID());
  try {
    const saved = await changeDirectorCatalog(db,{action:'derive',key:director.id,expectedRevision:0,profile});
    const key = saved.versions[0].id+'@1';
    const active = await changeDirectorCatalog(db,{action:'activate',key,expectedRevision:saved.revision});
    assert.equal(active.active,key);
    const request = {op:'codex.consult',id:'brief-is-local',text:question};
    assert.deepEqual(validateRequest(request),request);
    for (const extra of [{profile},{systemPrompt:profile.brief},{facets:profile.facets}]) {
      assert.throws(()=>validateRequest({...request,...extra}));
    }
  } finally {await db.close();}
  const calls:string[]=[];
  type Connector = NonNullable<Parameters<typeof consultText>[3]>;
  const connect:Connector = async cwd => {
    const client:Awaited<ReturnType<Connector>> = {
      onEvent:()=>{},onFailure:()=>{},close:async()=>{},
      async rpc(method, raw) {
        assert.ok(raw && typeof raw==='object');
        const params=raw as Record<string,unknown>;
        calls.push(method);
        if (method==='account/read') return {account:{type:'chatgpt'}};
        if (method==='thread/start') {
          assert.equal(params.baseInstructions,director.systemPrompt);
          assert.ok(!JSON.stringify(params).includes(profile.brief));
          assert.equal(typeof params.developerInstructions,'string');
          assert.match(String(params.developerInstructions),/cannot inspect a project, use tools/);
          assert.deepEqual(params.dynamicTools,[]);
          assert.deepEqual(params.runtimeWorkspaceRoots,[]);
          return {thread:{id:'synthetic',ephemeral:true,path:null},cwd,modelProvider:'openai',
            approvalPolicy:'never',sandbox:{type:'readOnly',networkAccess:false},runtimeWorkspaceRoots:[],instructionSources:[]};
        }
        assert.equal(method,'turn/start');
        assert.deepEqual(params.input,[{type:'text',text:question}]);
        assert.deepEqual(params.environments,[]);
        client.onEvent({method:'item/completed',params:{threadId:'synthetic',turnId:'once',
          item:{type:'agentMessage',phase:'final_answer',text:'先看鼻影与眼内亮点。'}}});
        client.onEvent({method:'turn/completed',params:{threadId:'synthetic',turn:{id:'once',status:'completed'}}});
        return {turn:{id:'once'}};
      }
    };
    return client;
  };
  assert.deepEqual(await consultText(question,undefined,AbortSignal.timeout(3000),connect),{text:'先看鼻影与眼内亮点。'});
  assert.deepEqual(calls,['account/read','thread/start','account/read','turn/start']);
});
