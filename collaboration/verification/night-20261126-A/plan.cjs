// A25/A26 exercise the actual Studio UI and storage with a temporary extension and a synthetic draft.
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
(async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-night-a-plan-')),ext=path.join(temp,'extension');
 await fs.cp(path.resolve('dist/extension'),ext,{recursive:true});
 const manifest=JSON.parse(await fs.readFile(path.join(ext,'manifest.json'),'utf8'));
 const sw=path.join(ext,manifest.background.service_worker);
 await fs.writeFile(sw,"chrome.runtime.connectNative=()=>{throw Error('offline A25/A26')};\n"+await fs.readFile(sw,'utf8'));
 const ctx=await chromium.launchPersistentContext(path.join(temp,'profile'),{headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--disable-sync','--disable-background-networking','--proxy-server=http://127.0.0.1:9','--load-extension='+ext,'--disable-extensions-except='+ext]});
 try{
  await ctx.route(/^https?:/,r=>r.abort());const page=await ctx.newPage();
  const id=(await fs.readFile('extension-id.txt','utf8')).trim();await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
  const rpc=(op,fields={})=>page.evaluate(async m=>{const r=await chrome.runtime.sendMessage({portraitStudio:1,...m});if(!r.ok)throw Error(r.error);return r.data;},{op,...fields});
  const list=()=>rpc('parameters.list'),state=()=>rpc('state');
  const button=(p,name)=>p.getByRole('button',{name,exact:true});
  const rows=await list(),cam=rows.find(r=>r.id==='camera_variation'),other=rows.find(r=>r.id==='lighting');
  const draft=(await state()).draft;await rpc('draft.save',{...draft,prompt:'A25-手写原文',expectedDraft:draft});
  const setCam=async(r,size,ratio,locks)=>{const config=structuredClone(r.config);config.preset='';config.lockedVariables=locks;config.choice={selections:{shot_size:[size],aspect_ratio:[ratio]},custom_values:{}};await rpc('parameters.save',{id:r.id,version:r.version,config});};
  await setCam(cam,'S10','R02',[]);
  await button(page,'色彩工作室').click();await button(page,'保存方案').click();
  const panel=page.getByRole('region',{name:'摄影方案'});const ck=panel.getByRole('checkbox',{name:/镜头/});
  await ck.check();await panel.getByRole('checkbox',{name:/光影|灯光/}).check();await panel.getByLabel('新方案名称').fill('A-组合');await button(panel,'将所选当前配置保存到方案库').click();
  await panel.getByLabel('方案库',{exact:true}).selectOption({label:'A-组合 · v1'});await button(panel,'关闭面板').click();
  await setCam((await list()).find(r=>r.id===cam.id),'S04','R01',['aspect_ratio']);
  await button(page,'保存方案').click();await panel.getByLabel('方案库',{exact:true}).selectOption({label:'A-组合 · v1'});await ck.check();
  const before=await list();assert.equal(await button(panel,'确认写回所选配置').count(),0);
  await button(panel,'预览参数变更').click();await panel.locator('.cs-review details').waitFor();
  const inspect=await panel.locator('.cs-review').innerText();assert.match(inspect,/锁定 1 项/);assert.deepEqual(await list(),before);
  await button(panel,'确认写回所选配置').click();await panel.locator('.cs-review').waitFor({state:'hidden'});if(await panel.getByRole('alert').count())throw Error(await panel.getByRole('alert').innerText());
  const after=await list(),result=after.find(r=>r.id===cam.id);assert.deepEqual(result.config.choice.selections.aspect_ratio,['R01']);assert.deepEqual(result.config.choice.selections.shot_size,['S10']);
  assert.deepEqual(after.find(r=>r.id===other.id),before.find(r=>r.id===other.id));assert.equal((await state()).draft.prompt,'A25-手写原文');
  console.log(JSON.stringify({browser:ctx.browser().version(),A25:'PASS',A26:'PASS',inspect,before:before.find(r=>r.id===cam.id).config.choice.selections,after:result.config.choice.selections,otherLibraryUnchanged:true,prompt:(await state()).draft.prompt},null,2));
 }finally{await ctx.close();assert.equal(path.dirname(temp),os.tmpdir());await fs.rm(temp,{recursive:true,force:true,maxRetries:3});}
})().catch(e=>{console.error(e);process.exitCode=1});
