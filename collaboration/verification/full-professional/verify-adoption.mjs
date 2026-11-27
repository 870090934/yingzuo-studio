import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdtemp,readFile,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const [folder,mode='conversation',pinFile='adoption-pin.json']=process.argv.slice(2);
const pin=JSON.parse(await readFile(new URL(pinFile,import.meta.url),'utf8'));
const root=await realpath(folder);
const sha=b=>createHash('sha256').update(b).digest('hex');
for(const [name,digest] of Object.entries(pin.checksums))assert.equal(sha(await readFile(join(root,name))),digest);
const manifest=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
assert.ok(!manifest.permissions.includes('nativeMessaging'));
const id=sha(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,c=>'abcdefghijklmnop'[parseInt(c,16)]);
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const browser=await chromium.launchPersistentContext(await mkdtemp(join(tmpdir(),'yingzuo-professional-adoption-')),{
  headless:true,offline:true,executablePath:process.env.CHROMIUM_PATH,viewport:{width:1440,height:900},
  args:['--disable-sync','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND',
    '--disable-extensions-except='+root,'--load-extension='+root]
});
const profileResults={};
try {
  const external=[],errors=[];
  await browser.route(/^https?:/i,r=>{external.push(r.request().method());return r.abort();});
  const page=await browser.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
  const ask=async(op,args={})=>page.evaluate(async input=>{
    const response=await chrome.runtime.sendMessage({portraitStudio:1,...input});
    if(!response?.ok)throw Error(response?.error||'missing response');
    return response.data;
  },{op,...args});
  const button=(name,parent=page)=>parent.getByRole('button',{name,exact:true});
  await page.getByRole('navigation',{name:'主导航'}).waitFor();
  const body='保留同一人物、双层袖口和主体左胸胸针；只调整画幅。';
  await ask('prefs.save',{prefs:{quick:{ratio:'1:1'}}});
  await ask('draft.save',{prompt:body,promptEdited:true});
  await ask('portraitLook.open',{schema:2});
  const libraries=await ask('parameters.list');
  const modules=[['camera_variation','aspect_ratio','R02'],['lighting','CR','CR03']].map(([owner,field,option])=>({
    id:owner,libraryVersion:libraries.find(l=>l.id===owner).config.library.version,
    preset:'',choice:{selections:{[field]:[option]},custom_values:{}},text:option
  }));
  const source=await ask('template.save',{template:{id:'',kind:'generation',name:'服装锚点复核',category:'摄影组合',
    description:'',instruction:body,preserve:[],change:[],variables:[],mode:'reference',count:1,ratio:'3:4',
    identityStrategy:'none',version:0,isDefault:false,sortOrder:0,createdAt:0,updatedAt:0,photography:{schema:1,modules}}});
  // Only the disposable fixture uses a stable ID. All previews, approvals and receipts use the actual host.
  const saved={...source,id:'synthetic-professional-two-owner-plan'};
  await page.evaluate(template=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('portrait-studio-v1');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction('templates','readwrite');
      tx.objectStore('templates').add(template);
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  }),saved);
  if(mode!=='profile') {
    const light=libraries.find(l=>l.id==='lighting');
    await ask('parameters.save',{id:light.id,version:light.version,config:{...light.config,lockedVariables:['CR']}});
  }
  await page.reload();
  await button('展开创作助手').click();
  const panel=page.getByRole('complementary',{name:'创作助手'});
  await panel.getByLabel('摄影组合').selectOption(saved.id);
  await button('连接本地助手',panel).click();
  await panel.getByText(/当前方案 服装锚点复核/).waitFor();
  if(mode==='profile') {
    await verifyProfile({page,panel,ask,button,saved,body});
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    console.log(JSON.stringify({source:pin.source,chromium:browser.browser().version(),mode,results:profileResults,errors,external},null,2));
  } else {
    if(mode==='conversation') {
      const send=async text=>{await panel.getByLabel('创作消息').fill(text);await button('发送',panel).click();};
      await send('侧光下怎样保留袖口细节？');
      await panel.getByText(/已识别为咨询/).waitFor();
      await send('帮我配置好当前方案');
    } else if(mode==='panel') {
      await button('查看当前方案的采用差异',panel.getByRole('region',{name:'导演建议'})).click();
    } else throw Error('未映射所选入口');
    const guarded=await ask('state');
    await button('预检所选差异',panel).click();
    const refusal=panel.getByText(/所选项包含已锁定的字段/);
    await refusal.waitFor();
    const deniedText=await refusal.innerText();
    assert.equal(await button('查看并确认整套',panel).count(),0);
    assert.deepEqual((await ask('state')).draft,guarded.draft);
    await panel.getByLabel(/光影.*CR03/).uncheck();
    await button('预检所选差异',panel).click();
    await panel.getByText(/关联画幅 1:1 → 3:4/).waitFor();
    const before=await ask('state');
    assert.equal(before.draft.prompt,body);
    await button('查看并确认整套',panel).click();
    const confirm=page.getByRole('dialog',{name:'确认应用整套差异'});
    await button('取消确认',confirm).click();
    const cancelled=await ask('state');
    assert.deepEqual(cancelled.draft,before.draft);
    assert.deepEqual(cancelled.prefs.quick,before.prefs.quick);
    await button('查看并确认整套',panel).click();
    await button('确认应用所选项',confirm).click();
    const receipt=panel.getByRole('region',{name:'事务回执'});
    await receipt.getByText(/原操作号/).waitFor();
    await receipt.getByText('查看宿主回执差异',{exact:true}).click();
    const after=await ask('state');
    assert.equal(after.draft.prompt,body);
    assert.equal(after.prefs.quick.ratio,'3:4');
    assert.deepEqual(after.draft.inputs.parameters.map(p=>[p.id,p.optionIds]),[['camera_variation',['R02']]]);
    assert.equal(after.jobs.length,0);
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    console.log(JSON.stringify({source:pin.source,chromium:browser.browser().version(),mode,planId:saved.id,planRevision:saved.version,
      config:modules.map(m=>[m.id,m.choice.selections]),body:after.draft.prompt,adopted:after.draft.inputs.parameters.map(p=>[p.id,p.optionIds]),
      receipt:await receipt.innerText(),lockedRefusal:deniedText,cancelledUnchanged:true,ratio:after.prefs.quick.ratio,jobs:after.jobs.length,errors,external},null,2));
  }
} finally {await browser.close();}

async function verifyProfile({page,panel,ask,button,saved,body}) {
  await panel.getByText('管理导演岗位',{exact:true}).click();
  const editor=panel.getByRole('group',{name:'本机岗位版本'});
  const name=editor.getByLabel('岗位名称');
  const brief=editor.getByLabel('本地工作简报');
  const selected=editor.getByRole('combobox');
  const description='合成简报 D-01。九镜沿用衣装。保留双层袖口与主体左胸胸针。';
  const caption='九镜服装连续性';
  await name.fill(caption);await brief.fill(description);
  await editor.getByText('选用专业分面',{exact:true}).click();
  for(const label of ['服装配饰','分镜'])await editor.getByLabel(label,{exact:true}).check();
  const list=()=>ask('agent.roles.list');
  const initial=await list();
  const original=()=>ask('agent.open',{planId:saved.id});
  const base=await original();
  assert.equal(base.role.id,'portrait-director');
  assert.equal(base.canApply,true);
  await button('创建衍生岗位',editor).click();

  await editor.getByRole('option',{name:caption+' · v1'}).waitFor({state:'attached'});
  const first=await selected.inputValue();
  const derived=await list();
  assert.equal(derived.active,initial.active);
  assert.equal(derived.versions.length,initial.versions.length+1);
  const v1=derived.versions.at(-1);
  assert.deepEqual(v1.facets,['服装配饰','分镜']);
  assert.equal(v1.parent,base.role.id+'@'+base.role.version);
  await button('启用所选版本',editor).click();
  await editor.getByText('当前启用 · '+caption,{exact:true}).waitFor();
  const custom=await original();
  assert.equal(custom.role.id,v1.id);
  assert.equal(custom.role.brief,description);
  assert.deepEqual(custom.role.readTools,base.role.readTools);
  const catalog=JSON.parse(await readFile(new URL('../../../src/shared/global-agent-professional/facets.json',import.meta.url),'utf8'));
  assert.deepEqual(custom.role.guidance,catalog.filter(f=>v1.facets.includes(f.domain)).map(f=>f.guidance));
  assert.equal(custom.canApply,false);
  assert.equal(custom.generation,'BLOCKED_MAPPING');
  const preview=await ask('agent.preview',{sessionId:custom.sessionId});
  assert.equal(preview.ok,false);
  const unauthorized=await ask('agent.read',{sessionId:custom.sessionId,request:{tool:'read_asset',assetRef:{id:'unselected',revision:'1'},purpose:'inspect'}});
  assert.equal(unauthorized.code,'DENIED');
  const state=await list();
  await assert.rejects(ask('agent.roles.change',{command:{action:'derive',key:first,expectedRevision:state.revision,
    profile:{name:caption,brief:description,facets:['未登记分面']}}}));
  assert.deepEqual(await list(),state);
  await editor.getByText('导入或导出岗位配置',{exact:true}).click();
  const archive=editor.getByLabel('岗位 JSON');
  await button('导出所选版本',editor).click();
  const exported=JSON.parse(await archive.inputValue());
  assert.deepEqual(exported,{schema:1,profile:{name:caption,brief:description,facets:v1.facets}});
  await archive.fill(JSON.stringify({...exported,profile:{...exported.profile,permissions:['generate']}}));
  await button('载入表单',editor).click();
  await panel.getByText(/请检查岗位名称、工作简报和已登记知识分面/).waitFor();
  assert.deepEqual(await list(),state);
  await archive.fill(JSON.stringify(exported));await button('载入表单',editor).click();
  await panel.getByText(/已读入表单/).waitFor();
  assert.deepEqual(await list(),state);
  await brief.fill(description+' 修订二，镜三记录袖口遮挡。');
  await button('保存新版本',editor).click();
  await editor.getByRole('option',{name:caption+' · v2'}).waitFor({state:'attached'});
  const v2=(await list()).versions.at(-1);
  assert.deepEqual((await list()).versions.find(p=>p.id===v1.id&&p.version===1),v1);
  assert.equal(v2.parent,first);
  assert.equal(v2.version,2);
  assert.equal((await list()).active,first);
  await selected.selectOption(first);
  assert.equal(await brief.inputValue(),description);
  await archive.fill(JSON.stringify(exported));await button('载入表单',editor).click();
  await name.fill('由导出配置建立的独立岗位');
  await button('创建衍生岗位',editor).click();
  await editor.getByRole('option',{name:'由导出配置建立的独立岗位 · v1'}).waitFor({state:'attached'});
  const imported=(await list()).versions.at(-1);
  assert.notEqual(imported.id,v1.id);
  assert.deepEqual(imported.facets,v1.facets);
  assert.equal(imported.brief,description);
  assert.equal(imported.parent,first);
  await assert.rejects(ask('agent.roles.change',{command:{action:'activate',key:first,expectedRevision:state.revision}}),/已变化/);
  await button('停用本地导演',editor).click();
  await editor.getByText('本地导演已停用',{exact:true}).waitFor();
  await assert.rejects(original(),/已停用/);
  const revoked=await ask('agent.read',{sessionId:custom.sessionId,request:{tool:'list_capabilities'}});
  assert.equal(revoked.code,'DENIED');
  await page.reload();
  await button('展开创作助手').click();
  await panel.getByText('管理导演岗位',{exact:true}).click();
  await editor.getByText('本地导演已停用',{exact:true}).waitFor();
  const durable=await list();
  assert.equal(durable.active,null);
  assert.deepEqual(durable.versions,[v1,v2,imported]);
  await selected.selectOption(base.role.id);
  await button('启用所选版本',editor).click();
  await editor.getByText('当前启用 · '+base.role.name,{exact:true}).waitFor();
  assert.equal((await original()).role.id,base.role.id);
  const after=await ask('state');
  assert.equal(after.draft.prompt,body);assert.equal(after.jobs.length,0);
  Object.assign(profileResults,{base:base.role.id,readTools:custom.role.readTools,versions:durable.versions,
    importPreviewWrote:false,importCreatedNewId:true,oldSession:revoked.code,unselectedAsset:unauthorized.code,customPreview:preview.reason,
    localRestored:true,bodyPreserved:true,jobs:after.jobs.length});
}
