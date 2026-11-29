import assert from 'node:assert/strict';

export async function verify(h) {
  const {page,report,okay,openWorkbench,records} = h;
  const button = (tab,name) => tab.getByRole('button',{name,exact:true});
  async function open(tab) {
    await button(tab,'展开创作助手').click();
    await tab.getByText('本地项目与历史对话',{exact:true}).click();
    try { await tab.getByRole('combobox',{name:/导演项目/}).waitFor({timeout:7000}); }
    catch (error) {
      report.workspaceDiagnostic=await tab.locator('.workbench-creative-agent').innerText();
      throw error;
    }
  }
  const focus = (tab,name) => tab.getByLabel(new RegExp('^'+name));
  const summary = (projectId,tab=page) => okay('director.workspace',{request:{op:'list',projectId}},tab);
  const read = (projectId,conversationId,tab=page) => okay('director.workspace',{request:{op:'read',projectId,conversationId}},tab);
  async function workspaceBytes(tab) {
    return {local:await tab.evaluate(()=>chrome.storage.local.get(['draft','prefs'])),
      stores:await records(['assets','images','cards','templates','jobs','creations'].map(table=>({table})))};
  }
  async function addProject(tab,name) {
    await focus(tab,'项目名称').fill(name);
    await button(tab,'新建项目').click();
    const current = focus(tab,'导演项目');
    await current.locator('option').filter({hasText:name}).waitFor({state:'attached'});
    await tab.waitForFunction(name => {
      const select = Array.from(document.querySelectorAll('select')).find(el=>el.closest('label')?.textContent?.startsWith('导演项目'));
      return select?.selectedOptions[0]?.textContent?.includes(name) && !!select.value;
    },name);
    return current.inputValue();
  }
  async function addConversation(tab,name) {
    await focus(tab,'对话名称').fill(name);
    await button(tab,'新建对话').click();
    await tab.getByText('读取已保存消息（0）',{exact:true}).waitFor();
    return focus(tab,'本地对话').inputValue();
  }

  const dataUrl=await page.evaluate(()=>Object.assign(document.createElement('canvas'),{width:8,height:8}).toDataURL('image/png'));
  const {id:assetId}=await okay('asset.add',{name:'联验本地引用图',dataUrl,setDraft:false});
  await open(page);
  const before = await workspaceBytes(page);
  assert.deepEqual((await summary(null)).conversations,[]);
  const a=await addProject(page,'合成项目甲');
  const first=await addConversation(page,'合成同名对话');
  await page.getByLabel(/允许本次会话搜索本地目录元数据/).check();
  await button(page,'连接本地助手').click();
  await page.getByText('查询授权资产',{exact:true}).click();
  await page.getByLabel('名称、类型或标签',{exact:true}).fill('联验本地引用图');
  await button(page,'搜索资产').click();
  await button(page,'在本地对话引用').click();
  await page.getByText(/@联验本地引用图 .* 本地查看/).waitFor();
  await page.evaluate(()=>{
    const original=chrome.runtime.sendMessage.bind(chrome.runtime);
    window.directorCalls=[];
    chrome.runtime.sendMessage=(request,...args)=>{
      if(['agent.read','agent.discuss'].includes(request.op))window.directorCalls.push(structuredClone(request));
      return original(request,...args);
    };
  });
  const textbox=page.getByRole('textbox',{name:'创作消息',exact:true});
  await textbox.fill('请解释合成画幅安排');
  const turn=page.locator('form').filter({has:textbox});
  await turn.getByRole('button',{name:'发送'}).click();
  await page.getByText('读取已保存消息（2）',{exact:true}).waitFor();
  const saved=await read(a,first);
  assert.equal(saved.messages.length,2);
  assert.ok(saved.messages[0].text.startsWith('请解释合成画幅安排\n\n@联验本地引用图'));
  assert.ok(saved.messages[0].text.includes(assetId));
  const sent=await page.evaluate(()=>window.directorCalls);
  const verified=sent.find(call=>call.op==='agent.read'&&call.request.tool==='read_asset');
  assert.equal(verified.request.purpose,'inspect');
  assert.equal(verified.request.assetRef.id,assetId);
  assert.ok(verified.request.assetRef.revision);
  assert.equal(sent.find(call=>call.op==='agent.discuss').userText,'请解释合成画幅安排');
  await page.getByText('长期偏好',{exact:true}).click();
  await button(page,'记为详细').click();
  await page.getByText('当前范围的回复详略记录为 详细。',{exact:true}).waitFor();
  const b=await addProject(page,'合成项目乙');
  const second=await addConversation(page,'合成同名对话');
  assert.notEqual(first,second);
  assert.equal((await read(b,second)).messages.length,0);
  assert.equal((await summary(b)).preferences.revision,0);

  const peer=await openWorkbench();
  await open(peer);
  await focus(peer,'导演项目').selectOption(a);
  await focus(peer,'本地对话').selectOption(first);
  await peer.getByText('读取已保存消息（2）',{exact:true}).waitFor();
  await peer.getByText('读取已保存消息（2）',{exact:true}).click();
  await button(peer,'删除此对话').click();
  await button(peer,'确认删除对话').click();
  await peer.getByText('读取已保存消息（2）',{exact:true}).waitFor({state:'detached'});
  assert.equal((await summary(a,peer)).conversations.length,0);
  assert.equal((await summary(b)).conversations[0].id,second);
  assert.deepEqual(await workspaceBytes(page),before);
  report.cases.directorWorkspace={projectA:a,projectB:b,conversationA:first,conversationB:second,
    archivedRoles:saved.messages.map(message=>message.role),otherProjectEmpty:true,deletedOnlyOriginalConversation:true,
    workbenchAndSixTablesUnchanged:true};
  report.cases.localMention={assetId,version:verified.request.assetRef.revision,purpose:verified.request.purpose,
    localTranscriptOnly:true,agentDiscussionTextUnchanged:true};
}
