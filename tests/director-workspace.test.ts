import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {directorWorkspaceRequest} from '../src/background/director-workspace';
import {Store} from '../src/background/store';
import type {
  DirectorConversationView, DirectorWorkspaceReceipt, DirectorWorkspaceView,
} from '../src/shared/director-workspace';

function fixture() {
  const name = 'director-workspace-' + crypto.randomUUID();
  const db = new Store(name);
  const peer = new Store(name);
  const call = <T>(input: unknown, connection = db) => directorWorkspaceRequest(connection, input) as Promise<T>;
  const list = (projectId: string | null) => call<DirectorWorkspaceView>({op: 'list', projectId});
  const createProject = async (operationId: string) =>
    (await call<DirectorWorkspaceReceipt>({op: 'create-project', operationId, name: '同名项目'})).entityId!;
  const createConversation = async (projectId: string | null, operationId: string) =>
    (await call<DirectorWorkspaceReceipt>({op: 'create-conversation', operationId, projectId, title: '同名会话'})).entityId!;
  const read = (projectId: string | null, conversationId: string, connection = db) =>
    call<DirectorConversationView>({op: 'read', projectId, conversationId}, connection);
  return {db, peer, call, list, createProject, createConversation, read,
    close: () => Promise.all([db.close(), peer.close()])};
}

test('legacy empty workspace is uncategorized, and same-title conversations stay isolated', async () => {
  const f = fixture();
  try {
    assert.deepEqual(await f.list(null), {projectId: null, projects: [], conversations: [],
      preferences: {revision: 0, items: []}});
    assert.deepEqual(await f.db.all('meta'), []);
    const projectA = await f.createProject('project-a');
    const projectB = await f.createProject('project-b');
    const first = await f.createConversation(projectA, 'session-a');
    const other = await f.createConversation(projectB, 'session-b');
    const loose = await f.createConversation(null, 'session-c');
    assert.deepEqual((await f.list(projectA)).conversations.map(item => item.id), [first]);
    assert.deepEqual((await f.list(projectB)).conversations.map(item => item.id), [other]);
    assert.deepEqual((await f.list(null)).conversations.map(item => item.id), [loose]);
    await assert.rejects(f.read(projectB, first), {code: 'DIRECTOR_SCOPE_NOT_FOUND'});
    for (const table of ['assets', 'images', 'templates', 'cards', 'creations', 'jobs'] as const)
      assert.deepEqual(await f.db.all(table), []);
  } finally { await f.close(); }
});

test('concurrent append, original receipt, and deleting only local conversation data', async () => {
  const f = fixture();
  try {
    const project = await f.createProject('project');
    const conversation = await f.createConversation(project, 'first');
    const neighbor = await f.createConversation(project, 'other');
    await f.db.put('meta', {id: 'unrelated-portrait-draft', value: {draft: '保留'}});
    const append = {op: 'append', projectId: project, conversationId: conversation,
      expectedRevision: 0, text: '合成专属正文', role: 'user', operationId: 'write-a'};
    const second = {...append, text: '竞争的另一份正文', operationId: 'write-b'};
    const results = await Promise.allSettled([f.call<DirectorWorkspaceReceipt>(append), f.call<DirectorWorkspaceReceipt>(second, f.peer)]);
    const success = results.find(item => item.status === 'fulfilled');
    const rejected = results.find(item => item.status === 'rejected');
    assert.ok(success?.status === 'fulfilled' && rejected?.status === 'rejected');
    assert.equal(rejected.reason.code, 'DIRECTOR_WORKSPACE_STALE');
    const receipt = success.value;
    const original = receipt.operationId === append.operationId ? append : second;
    assert.deepEqual(await f.call(original, f.peer), receipt);
    assert.deepEqual(await f.call({op: 'check', operationId: receipt.operationId, projectId: project}, f.peer), receipt);
    assert.equal(await f.call({op: 'check', operationId: receipt.operationId, projectId: null}), null);
    await assert.rejects(f.call({...original, text: '其他意图'}), {code: 'DIRECTOR_OPERATION_USED'});
    assert.equal((await f.read(project, conversation)).messages.length, 1);
    const deletion = {op: 'delete-conversation', projectId: project, operationId: 'delete',
      conversationId: conversation, expectedRevision: 1};
    await f.call(deletion);
    await assert.rejects(f.read(project, conversation), {code: 'DIRECTOR_SCOPE_NOT_FOUND'});
    await assert.rejects(f.call({...append, role: 'assistant', operationId: 'late', expectedRevision: 1}), {code: 'DIRECTOR_SCOPE_NOT_FOUND'});
    assert.deepEqual((await f.read(project, neighbor)).messages, []);
    assert.deepEqual(await f.db.get('meta', 'unrelated-portrait-draft'), {id: 'unrelated-portrait-draft', value: {draft: '保留'}});
    const records = JSON.stringify(await f.db.all('meta'));
    assert.ok(!records.includes(append.text) && !records.includes(second.text));
  } finally { await f.close(); }
});

test('preferences have explicit consent, compare-and-swap and independent scope', async () => {
  const f = fixture();
  try {
    const project = await f.createProject('project');
    const input = {op: 'set-preference', projectId: project, operationId: 'prefs', expectedRevision: 0,
      preference: {key: 'detail', value: 'detailed'}, confirmed: true};
    await assert.rejects(f.call({...input, confirmed: false}), {code: 'DIRECTOR_WORKSPACE_INVALID'});
    await assert.rejects(f.call({...input, preference: {key: 'attachments', value: 'always'}}), {code: 'DIRECTOR_WORKSPACE_INVALID'});
    await f.call(input);
    assert.deepEqual((await f.list(project)).preferences, {revision: 1, items: [input.preference]});
    assert.deepEqual((await f.list(null)).preferences, {revision: 0, items: []});
    const remove = {op: 'clear-preference', projectId: project, operationId: 'remove', key: 'detail',
      expectedRevision: 0, confirmed: true};
    await assert.rejects(f.call(remove, f.peer), {code: 'DIRECTOR_WORKSPACE_STALE'});
    await f.call({...remove, expectedRevision: 1}, f.peer);
    assert.deepEqual((await f.list(project)).preferences, {revision: 2, items: []});
  } finally { await f.close(); }
});
