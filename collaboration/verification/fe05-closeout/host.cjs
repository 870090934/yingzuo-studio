/* Targeted extension verification with isolated synthetic browser profiles. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const output=path.resolve(process.argv[2]||path.join(os.tmpdir(),'yingzuo-fe05-closeout'));
const root=path.resolve(__dirname,'../../..');

async function run(){
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-fe05-closeout-'));
  const extension=path.join(temp,'extension');
  await fs.mkdir(output,{recursive:true});
  await fs.cp(path.join(root,'dist/extension'),extension,{recursive:true});
  const manifestPath=path.join(extension,'manifest.json');
  const manifest=JSON.parse(await fs.readFile(manifestPath,'utf8'));
  manifest.permissions=manifest.permissions.filter(permission=>permission!=='nativeMessaging');
  manifest.host_permissions=[];
  manifest.content_scripts=[];
  await fs.writeFile(manifestPath,JSON.stringify(manifest));
  const id=(await fs.readFile(path.join(root,'extension-id.txt'),'utf8')).trim();
  const url='chrome-extension://'+id+'/index.html?standalone=1';
  const evidence={scope:'real extension; isolated synthetic profiles; no native or models',cases:[],errors:[]};
  let browser,page;
  async function launch(profile){
    browser=await chromium.launchPersistentContext(path.join(temp,profile),{
      executablePath:process.env.CHROMIUM_PATH,headless:true,viewport:{width:1340,height:1000},acceptDownloads:true,
      args:['--disable-background-networking','--disable-sync','--no-first-run','--proxy-server=http://127.0.0.1:9',
        '--disable-extensions-except='+extension,'--load-extension='+extension],
    });
    await browser.route(/^https?:\/\//,route=>route.abort());
    evidence.browser=browser.browser().version();
    page=await browser.newPage();
    page.on('pageerror',error=>evidence.errors.push(error.message));
    await page.goto(url);
    await button(page,'人像风格预览').waitFor();
  }
  const button=(root,name)=>root.getByRole('button',{name,exact:true});
  const shot=name=>page.screenshot({path:path.join(output,name+'.png'),animations:'disabled'});
  async function rpc(op,args={}){
    const result=await page.evaluate(message=>chrome.runtime.sendMessage({portraitStudio:1,...message}),{op,...args});
    if(!result.ok)throw Error(op+' · '+result.error);
    return result.data;
  }
  async function stage(file){
    await page.getByRole('navigation',{name:'工作台导航'}).getByRole('button',{name:'设置',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'工作台设置',exact:true});
    await dialog.locator('input[accept*=".zip"]').setInputFiles(file);
    await button(dialog,'确认导入').waitFor();
    return dialog;
  }
  async function inspect(picked=[]){
    const directory=await rpc('portraitLook.open',{schema:2});
    const look={id:'integration-camera-color',revision:['1',...directory.context.owners.filter(r=>['camera_variation','photographic_color'].includes(r.owner)).map(r=>r.libraryDigest)].join('.')};
    return rpc('portraitLook.inspect',{schema:2,choice:{creationKey:directory.creationKey,look:{id:look.id,revision:look.revision},mode:'full',picked}});
  }
  const hand='FE05 收尾 · 备份合成草稿';
  async function seed(){
    const image=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');canvas.width=96;canvas.height=96;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#576e89';ctx.fillRect(0,0,96,96);
      return canvas.toDataURL();
    });
    const asset=await rpc('asset.add',{name:'测试人物参考',dataUrl:image,setDraft:false});
    const card=await rpc('card.save',{card:{name:'测试人物',sourceIds:[asset.id],mainSourceId:asset.id,referenceAssetIds:[asset.id]}});
    const state=await rpc('state');
    await rpc('prefs.save',{prefs:{quick:{characterId:card.id,mode:'prompt',count:1,batch:'variants',ratio:'1:1'}}});
    const draft=await rpc('draft.save',{expectedDraft:state.draft,prompt:hand,inputs:{identity:true,source:false,recipe:true,decompose:false,white:false}});
    assert(draft.saved);
    await button(page,'人像风格预览').click();
    const panel=page.getByRole('dialog',{name:'人像风格预览',exact:true});
    await panel.getByText(/普通创作沿用工作台原有流程/).waitFor();
    await shot('ordinary-capability');
    await button(panel,'关闭').click();
    const start=await inspect();
    const primary=start.differences.find(row=>row.source==='selection'&&row.owner==='camera_variation');
    const plan=await inspect([primary.id]);
    const result=await rpc('portraitLook.dispatch',{schema:2,operation:{creationKey:plan.context.creationKey,
      requestId:'seed-backup-receipt',action:'apply',approval:plan.approval}});
    assert.equal(result.state,'applied');
    return result.receiptId;
  }
  try{
    await launch('source');
    const receiptId=await seed();
    await page.getByRole('navigation',{name:'工作台导航'}).getByRole('button',{name:'设置',exact:true}).click();
    const settings=page.getByRole('dialog',{name:'工作台设置',exact:true});
    const [download]=await Promise.all([page.waitForEvent('download'),button(settings,'导出完整 ZIP').click()]);
    const zip=path.join(temp,'closeout-fixture.zip');
    await download.saveAs(zip);
    assert((await fs.stat(zip)).size>0);
    await button(settings,'关闭').click();

    const occupied=await stage(zip);
    const blocked=occupied.getByRole('checkbox',{name:'恢复人像风格草稿及回执',exact:true});
    await blocked.and(occupied.locator(':disabled')).waitFor();
    assert.match(await blocked.evaluate(node=>document.getElementById(node.getAttribute('aria-describedby')).textContent),/草稿|空工作台/);
    assert.equal((await rpc('state')).draft.prompt,hand);
    assert((await inspect()).receipts.some(item=>item.id===receiptId));
    await occupied.locator('.backup-preview').evaluate(node=>node.closest('section').scrollIntoView({block:'center'}));
    await shot('backup-occupied');
    await browser.close();
    browser=undefined;

    await launch('ordinary-import');
    const unchecked=await stage(zip);
    assert.equal(await unchecked.getByRole('checkbox',{name:'恢复人像风格草稿及回执',exact:true}).isChecked(),false);
    await button(unchecked,'确认导入').click();
    await page.getByText(/导入完成/).waitFor();
    const empty=(await rpc('state')).draft;
    assert(!empty.prompt);
    await button(unchecked,'关闭').click();
    const race=await stage(zip);
    const raceOption=race.getByRole('checkbox',{name:'恢复人像风格草稿及回执',exact:true});
    await raceOption.check();
    const changed='预检之后保留这份新草稿';
    assert((await rpc('draft.save',{expectedDraft:empty,prompt:changed})).saved);
    await button(race,'确认导入').click();
    await race.getByRole('alert').filter({hasText:/空工作台|已有权威草稿/}).waitFor();
    assert(await raceOption.isChecked());
    assert.equal((await rpc('state')).draft.prompt,changed);
    await browser.close();
    browser=undefined;

    await launch('restore');
    const clean=await stage(zip);
    await clean.getByRole('checkbox',{name:'恢复人像风格草稿及回执',exact:true}).check();
    await clean.locator('.backup-preview').evaluate(node=>node.closest('section').scrollIntoView({block:'center'}));
    await shot('backup-option');
    await button(clean,'确认导入').click();
    await page.getByText(/人像风格草稿及回执已恢复/).waitFor();
    await shot('backup-restored');
    const restored=await rpc('state');
    assert.equal(restored.draft.prompt,hand);
    assert.equal(restored.prefs.quick.ratio,'3:4');
    const guardResult=await page.evaluate(({inputs,prompt})=>chrome.runtime.sendMessage({
      portraitStudio:1,op:'job.create',request:{kind:'generate',inputs,prompt,mode:'prompt',ratio:'3:4',count:1},
    }),restored.draft);
    assert(!guardResult.ok);
    assert.match(guardResult.error,/本次请求使用已采用的人像风格/);
    const ordinary=await page.evaluate(()=>chrome.runtime.sendMessage({
      portraitStudio:1,op:'job.create',request:{kind:'generate',prompt:'',mode:'prompt',ratio:'1:1',count:1,
        inputs:{identity:false,source:false,recipe:true,decompose:false,white:false}},
    }));
    assert(!ordinary.ok);
    assert.match(ordinary.error,/已勾选画面配方，请先填写配方/);
    const ordinaryContinuation=await page.evaluate(()=>chrome.runtime.sendMessage({portraitStudio:1,op:'job.continueMany',requests:[]}));
    assert(!ordinaryContinuation.ok);
    assert.match(ordinaryContinuation.error,/请选择同一作品的继续创作方案/);
    assert.equal((await rpc('state')).jobs.length,0);
    const readBack=await inspect();
    const historical=readBack.receipts.find(receipt=>receipt.id===receiptId);
    assert.equal(historical?.subject,'测试人物');
    assert.equal(historical.canUndo,false);
    evidence.cases.push('real ZIP backup; default ordinary import; explicit empty-workbench restore; occupied precheck and commit-time guard');

    await button(clean,'关闭').click();
    await button(page,'人像风格预览').click();
    let look=page.getByRole('dialog',{name:'人像风格预览'});
    await look.getByText(/当前草稿已采用人像风格/).waitFor();
    await shot('look-capability');
    evidence.cases.push('ordinary and adopted-Look hints differ; only Look request is gated; ordinary requests reach their own input validation and queue stays empty');
    const directory=await rpc('portraitLook.open',{schema:2});
    const visible=await rpc('portraitLook.inspect',{schema:2,choice:{creationKey:directory.creationKey,look:directory.looks[0],mode:'full',picked:[]}});
    const color=visible.differences.find(row=>row.source==='selection'&&row.owner==='photographic_color');
    await look.getByRole('checkbox',{name:'摄影色彩 '+color.name,exact:true}).check();
    await button(look,'检查并确认').click();
    await page.evaluate(()=>{
      const send=chrome.runtime.sendMessage.bind(chrome.runtime);
      window.fe05Closeout={settlements:[],checks:[]};
      chrome.runtime.sendMessage=async (...args)=>{
        const message=args[0];
        const state=window.fe05Closeout;
        if(message?.op==='portraitLook.dispatch'&&!state.original){
          state.original=message.operation;
          throw Error('Test dropped the original request before forwarding it');
        }
        if(message?.op==='portraitLook.check'){
          (message.settleMissing?state.settlements:state.checks).push(message.requestId);
        }
        return send(...args);
      };
    });
    const confirm=page.getByRole('dialog',{name:'确认采用人像风格'});
    await button(confirm,'确认采用').click();
    let status=look.getByRole('region',{name:'操作状态'});
    await status.getByText('结果待核对',{exact:true}).waitFor();
    const original=await page.evaluate(()=>window.fe05Closeout.original);
    await browser.close();
    browser=undefined;
    await launch('restore');
    await button(page,'人像风格预览').click();
    look=page.getByRole('dialog',{name:'人像风格预览'});
    status=look.getByRole('region',{name:'操作状态'});
    await status.getByText('结果待核对',{exact:true}).waitFor();
    await page.evaluate(()=>{
      const send=chrome.runtime.sendMessage.bind(chrome.runtime);
      window.fe05Closeout={settlements:[]};
      chrome.runtime.sendMessage=async (...args)=>{
        const message=args[0];
        if(message?.op==='portraitLook.check'&&message.settleMissing)window.fe05Closeout.settlements.push(message.requestId);
        return send(...args);
      };
    });
    await button(status,'核对原操作').click();
    await button(status,'结束未提交请求').waitFor();
    const before=await rpc('portraitLook.check',{schema:2,creationKey:original.creationKey,requestId:original.requestId});
    assert.equal(before.state,'unknown');
    assert.equal(before.pending,false);
    await shot('pending-exit');
    await button(status,'结束未提交请求').click();
    await status.getByText('原请求已结束',{exact:true}).waitFor();
    const after=await rpc('portraitLook.check',{schema:2,creationKey:original.creationKey,requestId:original.requestId});
    assert.equal(after.state,'expired');
    assert.equal(after.reason.code,'REQUEST_NOT_RECEIVED');
    const late=await rpc('portraitLook.dispatch',{schema:2,operation:original});
    assert(['expired','blocked'].includes(late.state));
    assert.equal((await inspect()).receipts.length,readBack.receipts.length);
    assert.deepEqual(await page.evaluate(()=>window.fe05Closeout.settlements),[original.requestId]);
    await look.getByRole('checkbox',{name:'摄影色彩 '+color.name,exact:true}).check();
    await button(look,'检查并确认').and(look.locator(':enabled')).waitFor();
    evidence.cases.push('request lost before send recovered across restart; read and explicit close remain separate; no late write');

    const library={library_id:'camera_variation',name:'联调空目录参数库',version:'fixture-no-catalog',
      template:{prefix:'',suffix:''},variables:[],presets:[],validation_rules:[]};
    await rpc('parameters.save',{id:library.library_id,version:0,config:{library,choice:{selections:{},custom_values:{}},
      preset:'',favorites:[],compact:false,cards:false}});
    await button(look,'刷新预览').click();
    await look.getByText(/当前自定义专业库缺少兼容参数/).first().waitFor();
    const history=look.getByRole('region',{name:'当前创作的操作回执'});
    await history.getByText(/采用 ·/).first().click();
    await history.getByText('回执 '+receiptId,{exact:true}).waitFor();
    await history.getByText(/测试人物/).waitFor();
    await history.scrollIntoViewIfNeeded();
    await shot('history-empty-catalog');
    evidence.cases.push('persisted receipt is independently read and expanded after replacing the camera library with an empty library');

    assert.deepEqual(evidence.errors,[]);
    for(const file of ['ui.js','background.js']){
      evidence[file]=createHash('sha256').update(await fs.readFile(path.join(extension,file))).digest('hex');
    }
    await fs.writeFile(path.join(output,'host-results.json'),JSON.stringify(evidence,null,2)+'\n');
    console.log(JSON.stringify(evidence,null,2));
  } finally {
    await browser?.close();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
