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
    const look=directory.looks[0];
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
    if(await blocked.isEnabled()){
      await blocked.check();
      await button(occupied,'确认导入').click();
      await page.getByText(/恢复人像风格草稿需要空工作台|已有权威草稿/).first().waitFor();
    }
    assert.equal((await rpc('state')).draft.prompt,hand);
    assert((await inspect()).receipts.some(item=>item.id===receiptId));
    await shot('backup-occupied');
    await browser.close();
    browser=undefined;

    await launch('ordinary-import');
    const unchecked=await stage(zip);
    assert.equal(await unchecked.getByRole('checkbox',{name:'恢复人像风格草稿及回执',exact:true}).isChecked(),false);
    await button(unchecked,'确认导入').click();
    await page.getByText(/导入完成/).waitFor();
    assert(!((await rpc('state')).draft.prompt));
    await browser.close();
    browser=undefined;

    await launch('restore');
    const clean=await stage(zip);
    await clean.getByRole('checkbox',{name:'恢复人像风格草稿及回执',exact:true}).check();
    await shot('backup-option');
    await button(clean,'确认导入').click();
    await page.getByText(/人像风格草稿及回执已恢复/).waitFor();
    await shot('backup-restored');
    const restored=await rpc('state');
    assert.equal(restored.draft.prompt,hand);
    assert.equal(restored.prefs.quick.ratio,'3:4');
    const readBack=await inspect();
    const historical=readBack.receipts.find(receipt=>receipt.id===receiptId);
    assert.equal(historical?.subject,'测试人物');
    assert.equal(historical.canUndo,false);
    evidence.cases.push('real ZIP backup; default ordinary import; explicit empty-workbench restore; occupied draft remains unchanged');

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
