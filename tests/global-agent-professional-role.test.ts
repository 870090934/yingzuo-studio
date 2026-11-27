import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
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
