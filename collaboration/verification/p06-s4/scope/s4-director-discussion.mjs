import { makeFixtures } from '../../p06-s2/scope/s2-fixtures.mjs';

export async function verify(runtime) {
  const { assert, report, page, okay, read, binding, records } = runtime;
  page.setDefaultTimeout(10000);
  const { create, draftRegion, byIntent } = await makeFixtures(runtime);
  const draft = await create('S4 导演讨论原入口');
  const allowed = '授权段 Q97 主体贴近窗边';
  const restricted = '未授权段 Q98 艺术家私稿';
  await byIntent(draft, { action: 'insert', text: allowed });
  const original = (await byIntent(draft, { action: 'insert', text: restricted })).current;
  const region = await draftRegion(draft);
  const panel = region.getByRole('region', { name: '导演草稿协作' });
  const button = name => panel.getByRole('button', { name, exact: true });
  const snapshot = () => records(['meta', 'jobs', 'creations', 'assets'].map(table => ({ table })));
  await page.evaluate(() => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    window.s4Discussion = [];
    chrome.runtime.sendMessage = async (...args) => {
      const response = await send(...args);
      if (['draft.advisory', 'agent.discuss', 'agent.read', 'draft.save'].includes(args[0]?.op)) {
        window.s4Discussion.push({ message: args[0], response });
      }
      return response;
    };
  });
  await button('与导演讨论本稿').click();
  await panel.getByLabel('第 1 段').check();
  await panel.getByLabel('允许读取所选段正文').check();
  await panel.getByLabel('允许建议和差异预览').check();
  await button('授权当前稿与范围').click();
  await button('请导演分析本稿').waitFor();
  const events = await page.evaluate(() => window.s4Discussion);
  const sessionId = events.find(row => row.message.request?.op === 'grant').message.sessionId;
  const announce = await okay('agent.read', { sessionId, request: { tool: 'list_capabilities' } });
  assert.equal(announce.ok, true);
  assert.ok(JSON.stringify(announce.data).includes('p06.readDraft'));
  assert.ok(JSON.stringify(announce.data).includes('p06.preview'));

  const before = await snapshot();
  const question = '请依据当前稿已授权段提出一条构图建议';
  await panel.getByLabel('本稿咨询问题').fill(question);
  await button('请导演分析本稿').click();
  await panel.getByText(new RegExp('已读正文.*' + allowed)).waitFor();
  assert.equal(await panel.getByText(restricted, { exact: true }).count(), 0);
  await button('选择此项并核对采用').waitFor();
  const after = await page.evaluate(() => window.s4Discussion);
  const discussion = after.find(row => row.message.op === 'agent.discuss' && row.message.userText === question);
  assert.ok(discussion.response.ok);
  assert.equal(discussion.response.data.ok, true);
  const suggestion = discussion.response.data.data.draftAdvice;
  assert.match(suggestion.summary, new RegExp(allowed));
  assert.ok(!JSON.stringify(suggestion).includes(restricted));
  assert.equal(suggestion.changes.length, 1);
  assert.ok(after.some(row => row.message.op === 'agent.read' && row.message.request.tool === 'p06.preview'));
  assert.ok(after.every(row => row.message.op !== 'draft.save'));
  assert.deepEqual(await snapshot(), before);

  await button('撤回本稿授权').click();
  await button('授权当前稿与范围').waitFor();
  const afterRevoke = await okay('agent.read', { sessionId, request: {
    tool: 'p06.readDraft', ...binding(original), view: 'paragraph', paragraphId: original.editor.paragraphs[0].paragraphId,
  } });
  assert.equal(afterRevoke.data.status, 'unavailable');
  assert.ok(!JSON.stringify(afterRevoke).includes(allowed));
  assert.equal((await read(draft)).draftRevision, original.draftRevision);
  report.cases['ED-06-14-actual-director-discussion-and-scoped-tool-registry'] = {
    passed: true, advertisedToolsFromLiveGrant: true, actualDiscussionReadOnlySelectedText: true,
    discussionProducedNativeAdvice: true, realToolDiffPreview: true, discussionAndPreviewZeroWrites: true,
    revokedReaderDenied: true,
  };
}
