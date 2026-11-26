import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {basename,join} from 'node:path';
import {unzipSync} from 'fflate';
import {candidateRoot,canonical,hash,safeChild} from '../first-install-candidate/artifact-checks.mjs';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const root=await candidateRoot(process.argv[2]),source=basename(root);
const manifest=JSON.parse(await readFile(await safeChild(root,'hashes.json'),'utf8'));
const {extensionId,variants:{current}}=manifest;
assert.equal(current.sourceSha,source);
const extension=await safeChild(root,current.extensionPath);
const packed=await readFile(await safeChild(root,current.zip));
assert.equal(hash(packed),current.zipSha256);
const packedFiles=unzipSync(packed);
for(const [name,digest] of Object.entries(current.files)){
  const file=await safeChild(root,current.extensionPath+'/'+name);
  assert.equal(hash(await readFile(file)),digest);
  assert.equal(hash(packedFiles['extension/'+name]),digest);
}
const actualManifest=JSON.parse(await readFile(await safeChild(root,current.extensionPath+'/manifest.json'),'utf8'));
assert.ok(current.files[actualManifest.background.service_worker]);
assert.equal(actualManifest.permissions.includes('nativeMessaging'),false);
assert.deepEqual(actualManifest.host_permissions??[],[]);
const verification=await safeChild(root,'verification',true);
await mkdir(verification,{recursive:true});
const evidence=await mkdtemp(join(verification,'frontend-'));
const profile=join(evidence,'profile');
const context=await chromium.launchPersistentContext(profile,{
  headless:true,executablePath:process.env.CHROMIUM_PATH,viewport:{width:1360,height:960},offline:true,
  args:['--disable-sync','--disable-background-networking','--no-first-run','--enable-unsafe-extension-debugging',
    '--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=<-loopback>','--host-resolver-rules=MAP * ~NOTFOUND',
    '--disable-extensions-except='+extension,'--load-extension='+extension],
});
const external=[],errors=[],results={};
const watch=page=>{page.on('pageerror',error=>errors.push(error.message));page.on('websocket',socket=>external.push(socket.url()));};
context.pages().forEach(watch);context.on('page',watch);
context.on('request',request=>{if(/^https?:/i.test(request.url()))external.push(request.url());});
await context.route(/^https?:/i,r=>r.abort());
const report={source,extension,extensionId,version:current.version,zipSha256:current.zipSha256,results,viewport:[],external,errors};
try{
  const cdp=await context.browser().newBrowserCDPSession();
  const found=(await cdp.send('Extensions.getExtensions')).extensions.find(item=>item.id===extensionId);
  assert.ok(found?.enabled);
  assert.equal(await canonical(found.path),await canonical(extension));
  assert.equal(found.version,current.version);
  const workerPath='chrome-extension://'+extensionId+'/'+actualManifest.background.service_worker;
  const worker=context.serviceWorkers().find(item=>item.url()===workerPath)
    ??await context.waitForEvent('serviceworker',{predicate:item=>item.url()===workerPath,timeout:15000});
  assert.equal(await worker.evaluate(()=>chrome.runtime.getManifest().version),current.version);
  const marker=await context.newPage();
  await marker.goto('data:text/html,<title>YingzuoWorkBenchFE</title>');
  await marker.bringToFront();
  const target=(await cdp.send('Target.getTargets',{filter:[{type:'tab'}]})).targetInfos.find(item=>item.title==='YingzuoWorkBenchFE');
  assert.ok(target);
  const url='chrome-extension://'+extensionId+'/index.html?standalone=1';
  await cdp.send('Extensions.triggerAction',{id:extensionId,targetId:target.targetId});
  let page;
  for(let wait=0;wait<180&&!page;wait++){
    page=context.pages().find(item=>item.url()===url);
    if(!page)await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.ok(page,'Extension icon did not open the workbench: '+context.pages().map(item=>item.url()).join(', '));
  page.setDefaultTimeout(7000);
  await page.getByRole('navigation',{name:'工作台导航'}).waitFor();
  const action=(name,owner=page)=>owner.getByRole('button',{name,exact:true});
  const panel=page.getByRole('complementary',{name:'创作助手',exact:true});
  const send=async text=>{const composer=panel.getByLabel('创作消息');await composer.fill(text);await composer.press('Control+Enter');};
  const ask=async(op,args={})=>{
    const response=await page.evaluate(message=>chrome.runtime.sendMessage(message),{portraitStudio:1,op,...args});
    assert.equal(response?.ok,true,response?.error);
    return response.data;
  };
  await action('展开创作助手').press('Enter');
  await panel.getByText(/本地规则 · 已保存工作台/).waitFor();
  await panel.getByText('方案库还没有可供选择的摄影组合。').waitFor();
  await send('如何拍侧光？');
  await panel.getByText(/已识别为咨询/).waitFor();
  await panel.getByLabel('创作消息').press('Escape');
  assert.equal(await action('展开创作助手').evaluate(el=>document.activeElement===el),true);
  results.I01='从扩展图标打开实际打包工作台，核对空方案目录与本地规则';
  const images=await page.evaluate(()=>['#2d587e','#775021','#516717','#a3314f'].map(color=>{
    const c=document.createElement('canvas');c.width=10;c.height=12;
    const g=c.getContext('2d');g.fillStyle=color;g.fillRect(0,0,c.width,c.height);
    return c.toDataURL();
  }));
  const first=(await ask('asset.add',{name:'同名合成图',dataUrl:images[0],setDraft:false})).id;
  const other=(await ask('asset.add',{name:'同名合成图',dataUrl:images[1],setDraft:false})).id;
  assert.notEqual(first,other);
  const portraits=[];
  for(const image of images.slice(2)){
    const id=(await ask('asset.add',{name:'合成人物色块',dataUrl:image,setDraft:false})).id;
    const card=await ask('card.save',{card:{name:'同名合成人物',sourceIds:[id],mainSourceId:id,referenceAssetIds:[id]}});
    portraits.push({assetId:id,cardId:card.id});
  }
  assert.notEqual(portraits[0].cardId,portraits[1].cardId);
  const body='汉字 é 与 😀，保留手写正文。';
  await ask('prefs.save',{prefs:{quick:{ratio:'1:1',characterId:portraits[0].cardId}}});
  await ask('draft.save',{sourceId:first,prompt:body,inputs:{identity:true,source:true,recipe:true,white:false,decompose:false}});
  await ask('portraitLook.open',{schema:2});
  const modules=[];
  const libs=await ask('parameters.list');
  for(const [id,field,option] of [['camera_variation','aspect_ratio','R02'],['lighting','CR','CR03']]){
    const record=libs.find(item=>item.id===id);
    assert.ok(record);
    const {config}=record;
    assert.ok(config.library?.version);
    const choice={selections:{[field]:[option]},custom_values:{}};
    modules.push({id,libraryVersion:config.library.version,preset:'',choice,text:'合成方案：'+option});
  }
  const saved=await ask('template.save',{template:{id:'',kind:'generation',name:'候选·合成摄影组合',category:'摄影组合',
    description:'',instruction:'保留构图、按明确参考用途拍摄。',preserve:[],change:[],variables:[],mode:'reference',
    count:1,ratio:'3:4',identityStrategy:'none',version:0,isDefault:false,sortOrder:0,createdAt:0,updatedAt:0,
    photography:{schema:1,modules}}});
  await page.reload();
  await action('展开创作助手').press('Enter');
  await panel.getByText(/本地规则 · 已保存工作台/).waitFor();
  await panel.getByText('查询授权资产',{exact:true}).press('Enter');
  await panel.getByLabel('名称、类型或标签').fill('同名合成图');
  await action('搜索资产',panel).press('Enter');
  const search=panel.getByRole('list',{name:'资产结果'});
  await search.waitFor();
  assert.ok((await search.innerText()).includes(first));
  assert.ok(!(await search.innerText()).includes(other));
  await panel.getByLabel('资产类型').selectOption('cards');
  await panel.getByLabel('名称、类型或标签').fill('同名合成人物');
  await action('搜索资产',panel).press('Enter');
  await search.waitFor();
  assert.ok((await search.innerText()).includes(portraits[0].cardId));
  assert.ok(!(await search.innerText()).includes(portraits[1].cardId));
  results.I02='真实本地元数据检索只回当前勾选同名样片及已选同名人物，未选资产未进入结果';
  await panel.getByLabel('摄影组合').selectOption(saved.id);
  await action('连接本地助手',panel).press('Enter');
  await panel.getByText(/当前方案 候选·合成摄影组合/).waitFor();
  await send('帮我配置好');
  await panel.getByRole('heading',{name:'整套配置'}).waitFor();
  await panel.getByLabel(/光影.*CR03/).uncheck();
  await action('预检所选差异',panel).press('Enter');
  await panel.getByText(/关联画幅 1:1 → 3:4/).waitFor();
  await action('查看并确认整套',panel).press('Enter');
  const confirm=page.getByRole('dialog',{name:'确认应用整套差异'});
  await confirm.waitFor();
  await page.screenshot({path:join(evidence,'确认选择性应用.png'),animations:'disabled'});
  await page.keyboard.press('Escape');
  await confirm.waitFor({state:'hidden'});
  assert.equal((await ask('state')).prefs.quick.ratio,'1:1');
  await action('查看并确认整套',panel).press('Enter');
  await action('确认应用所选项',confirm).press('Enter');
  const receipt=panel.getByRole('region',{name:'事务回执'});
  await receipt.getByText(/已应用全部所选项/).waitFor();
  await receipt.getByText(/原操作号/).waitFor();
  await page.screenshot({path:join(evidence,'所选项目回执.png'),animations:'disabled'});
  const updated=await ask('state');
  assert.equal(updated.prefs.quick.ratio,'3:4');
  assert.equal(updated.draft.prompt,body);
  assert.equal(updated.draft.inputs.parameters.find(item=>item.id==='lighting'),undefined);
  results.I03='真实摄影组合→排除光影→预检→取消不写→确认→已保存镜头及原操作号，保留手写正文';
  await action('连接本地助手',panel).press('Enter');
  await panel.getByText(/本地规则 · 已保存工作台/).waitFor();
  await send('按刚才方案直接出九张');
  await panel.getByText(/尚未提交作业/).waitFor();
  await panel.getByText(/当前没有可验证的报价及隔离通道/).waitFor();
  assert.equal((await ask('state')).jobs.length,0);
  results.I04='缺真实报价/隔离通道，收到明确阻断且没有创建任何任务';

  await send('帮我配置好');
  await panel.getByRole('heading',{name:'整套配置'}).waitFor();
  await panel.getByLabel(/镜头.*R02/).uncheck();
  await action('预检所选差异',panel).press('Enter');
  await action('查看并确认整套',panel).press('Enter');
  await page.evaluate(()=>{
    const original=chrome.runtime.sendMessage.bind(chrome.runtime);
    window.__feOperationTrace={confirm:[],check:[]};
    chrome.runtime.sendMessage=(message,...args)=>{
      if(message?.op==='agent.check')window.__feOperationTrace.check.push(message.operationId);
      const reply=original(message,...args);
      if(message?.op!=='agent.confirm')return reply;
      window.__feOperationTrace.confirm.push(message.operationId);
      return reply.then(result=>{
        if(!result?.data?.ok)return result;
        throw Error('验收注入：隐藏已实际提交的原回执');
      });
    };
  });
  await action('确认应用所选项',confirm).evaluate(button=>{button.click();button.click();});
  await panel.getByText(/结果待核对 · 原操作号/).waitFor();
  const original=(await page.evaluate(()=>window.__feOperationTrace.confirm))[0];
  assert.ok(original);
  await action('核对原操作',panel).press('Enter');
  await receipt.getByText('原操作号 '+original,{exact:true}).waitFor();
  const trace=await page.evaluate(()=>window.__feOperationTrace);
  assert.deepEqual(trace,{confirm:[original],check:[original]});
  assert.ok((await ask('state')).draft.inputs.parameters.some(item=>item.id==='lighting'));
  results.I03Original='受信 UI 确认由真实事务提交；传输测试仅丢弃已提交回执，双击仍只提交一次，随后按同一操作号读回';

  await action('核对提示词与参考预算').press('Enter');
  const budget=page.getByRole('dialog',{name:'提示词与参考预算'});
  await action('核对本次输入',budget).press('Enter');
  await budget.getByText(/已核对本地上限/).waitFor();
  await budget.getByText('各层计量与本地上限').press('Enter');
  await budget.getByText('上限 48,000 UTF-16 单元',{exact:true}).waitFor();
  assert.ok(await budget.getByText(/上限 32,768 UTF-16 单元/).count()>0);
  const attachments=budget.getByRole('list',{name:'参考图实际顺序'});
  const actual=await attachments.locator('li').allTextContents();
  assert.equal(actual.length,2);
  assert.ok(actual[0].includes('source · '+first));
  assert.ok(actual[1].includes('identity · '+portraits[0].assetId));
  await budget.getByText(/远端 tokenizer.*费用未知/).waitFor();
  await page.screenshot({path:join(evidence,'正文与附件分层预算.png'),animations:'disabled'});
  await page.keyboard.press('Escape');
  results.PB='真实工作台逐层 UTF-16/码点/UTF-8 计量、48,000/32,768 上限及有序附件，正文保留';

  await action('方案库').press('Enter');
  const templates=page.getByRole('dialog',{name:'方案库'});
  await action('生图配方',templates).press('Enter');
  const photography=templates.locator('article').filter({hasText:'候选·合成摄影组合'});
  await photography.getByText(/写回所选配置器/).waitFor();
  await action('使用这套',photography).press('Enter');
  await templates.waitFor({state:'hidden'});
  assert.equal(await page.getByLabel('本次生图配方').inputValue(),saved.id);
  let beforeRecipe;
  for(let i=0;i<25;i++){
    beforeRecipe=(await ask('state')).draft;
    if(beforeRecipe.inputs?.generationRecipeId===saved.id)break;
    await new Promise(resolve=>setTimeout(resolve,80));
  }
  assert.equal(beforeRecipe?.inputs?.generationRecipeId,saved.id);
  const beforeSettings=await ask('parameters.list');
  const light=beforeSettings.find(item=>item.id==='lighting');
  await action('方案库').press('Enter');
  await action('生图配方',templates).press('Enter');
  await action('选择性载入摄影组合',photography).press('Enter');
  const schemes=page.getByRole('region',{name:'摄影方案'});
  await schemes.getByLabel('方案库',{exact:true}).waitFor();
  assert.equal(await schemes.getByLabel('方案库',{exact:true}).inputValue(),saved.id);
  assert.equal(await schemes.getByRole('checkbox').count(),6);
  const lightChoice=schemes.getByRole('checkbox',{name:new RegExp(light.config.library.name)});
  await lightChoice.check();
  await action('预览参数变更',schemes).press('Enter');
  await schemes.getByText(/当前工作台配方保持原样/).waitFor();
  await page.screenshot({path:join(evidence,'摄影组合写回目标.png'),animations:'disabled'});
  await action('确认写回所选配置',schemes).press('Enter');
  await page.waitForFunction(()=>document.querySelector('.cs-studio footer')?.textContent?.includes('已写回所选配置器')
    ||document.querySelector('.cs-link [role="alert"]')?.textContent);
  assert.equal(await schemes.getByRole('alert').count(),0,await schemes.getByRole('alert').allTextContents());
  const afterSettings=await ask('parameters.list');
  for(const before of beforeSettings){
    assert.equal(afterSettings.find(item=>item.id===before.id).version,before.version+Number(before.id==='lighting'));
  }
  assert.deepEqual((await ask('state')).draft,beforeRecipe);
  for(const control of await schemes.getByRole('checkbox').all())await control.check();
  await schemes.getByLabel('新方案名称').fill('候选·六库保存回读');
  await action('将所选当前配置保存到方案库',schemes).press('Enter');
  await page.waitForFunction(()=>document.querySelector('.cs-studio footer')?.textContent?.includes('已保存到方案库的生图配方')
    ||document.querySelector('.cs-link [role="alert"]')?.textContent);
  assert.equal(await schemes.getByRole('alert').count(),0,await schemes.getByRole('alert').allTextContents());
  const six=(await ask('state')).templates.find(item=>item.name==='候选·六库保存回读');
  assert.equal(six.photography.schema,1);
  assert.deepEqual(six.photography.modules.map(item=>item.id).sort(),
    ['camera_variation','female_body','image_quality','lighting','photographic_color','skin_surface']);
  await action('关闭面板',schemes).press('Enter');
  await action('关闭',page.locator('dialog.cs-dialog .cs-top')).press('Enter');
  await page.locator('dialog.cs-dialog[open]').waitFor({state:'hidden'});
  if(await templates.isVisible())await templates.getByRole('button',{name:'关闭',exact:true}).press('Enter');
  results.M='同一实包验证六库保存 schema 1、仅写回选中光影配置器及「使用这套」的真实配方 ID；写回未改变草稿';

  await page.getByLabel('本次生图配方').selectOption('');
  const long='界'.repeat(34000);
  const editor=page.getByLabel('创作提示词');
  await editor.fill(long);
  await action('核对提示词与参考预算').press('Enter');
  await action('核对本次输入',budget).press('Enter');
  await budget.getByText(/超出本地上限/).waitFor();
  const violations=budget.getByRole('list',{name:'超限项目'});
  await violations.getByText(/原生请求.*32,768 UTF-16 单元/).waitFor();
  await page.screenshot({path:join(evidence,'提示词超限仍保留原文.png'),animations:'disabled'});
  await page.keyboard.press('Escape');
  assert.equal(await editor.inputValue(),long);
  assert.equal((await ask('state')).jobs.length,0);
  await editor.fill(body);
  results.PBOverflow='工作台真实读回 32,768 UTF-16 原生上限超出，保留 34,000 UTF-16 原文，零作业';

  for(const width of [320,375,570,1024,1440]){
    await page.setViewportSize({width,height:800});
    if(await panel.isVisible())await action('收起侧栏',panel).press('Enter');
    const compact=await page.evaluate(()=>document.documentElement.scrollWidth);
    await action('展开创作助手').press('Enter');
    await panel.getByRole('heading',{name:'创作助手',exact:true}).waitFor();
    const expanded=await page.evaluate(()=>document.documentElement.scrollWidth);
    assert.ok(expanded<=Math.max(width,compact),'Assistant introduced a horizontal scroll at '+width);
    report.viewport.push({width,compact,expanded});
    if(width===375)await page.screenshot({path:join(evidence,'375px-实际工作台.png'),animations:'disabled'});
    await panel.getByLabel('创作消息').press('Escape');
    assert.equal(await action('展开创作助手').evaluate(el=>document.activeElement===el),true);
  }
  results.GA40='五种宽度键盘进入与退出，焦点返回原入口，助手未引入横向溢出';
  if(process.argv.includes('--active-look')){
    const prior=(await ask('state')).draft;
    await ask('prefs.save',{prefs:{quick:{provider:'codex',count:1,batch:'variants'}}});
    assert.equal((await ask('draft.save',{...prior,expectedDraft:prior,prompt:body,
      inputs:{source:true,identity:true,recipe:true,decompose:false,white:false}})).saved,true);
    const directory=await ask('portraitLook.open',{schema:2});
    const look=directory.looks.find(item=>item.id.toUpperCase()==='PS01');
    assert.ok(look);
    const choice={creationKey:directory.creationKey,look:{id:look.id,revision:look.revision},mode:'short',picked:[]};
    const inspection=await ask('portraitLook.inspect',{schema:2,choice});
    const row=inspection.differences.find(item=>item.source==='selection'&&item.owner==='camera_variation'&&!item.reason);
    assert.ok(row);
    const chosen=await ask('portraitLook.inspect',{schema:2,choice:{...choice,picked:[row.id]}});
    assert.ok(chosen.approval);
    const adoption=await ask('portraitLook.dispatch',{schema:2,operation:{creationKey:directory.creationKey,
      action:'apply',requestId:crypto.randomUUID(),approval:chosen.approval}});
    assert.equal(adoption.state,'applied');
    await page.reload();
    await page.evaluate(()=>{
      const original=chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage=async(message,...args)=>{
        const reply=await original(message,...args);
        if(message?.op==='agent.budget')window.__lookBudget={request:message.request,reply};
        return reply;
      };
    });
    await action('核对提示词与参考预算').press('Enter');
    await action('核对本次输入',budget).press('Enter');
    await budget.getByText(/已核对本地上限/).waitFor();
    const trace=await page.evaluate(()=>window.__lookBudget);
    const frozen=(await ask('portraitLook.generationPreview',{schema:1,request:trace.request})).frozen;
    const [rowBudget]=trace.reply.data;
    assert.ok(frozen.receiptIds.includes(adoption.receiptId));
    assert.equal(rowBudget.promptDigest,hash(Buffer.from(frozen.channelText,'utf8')));
    assert.equal(rowBudget.ratio,frozen.ratio);
    assert.deepEqual(rowBudget.orderedImages.map(item=>item.assetId),frozen.attachments.map(item=>item.asset.id));
    assert.equal((await ask('state')).jobs.length,0);
    await page.screenshot({path:join(evidence,'已采用Look冻结预算.png'),animations:'disabled'});
    results.PBActiveLook='PS01 已采用后，正常工作台预算的包装正文散列、画幅和逐图顺序与原生成确认的冻结数据一致；零作业';
  }
  assert.deepEqual(external,[]);
  assert.deepEqual(errors,[]);
  report.status='PASS';
} catch(error) {
  report.status='FAIL';
  report.error=String(error?.stack??error);
  throw error;
} finally {
  await writeFile(join(evidence,'browser-results.json'),JSON.stringify(report,null,2)+'\n');
  console.log(evidence);
  await context.close();
}
