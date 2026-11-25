/* Real extension service test. All writes are in a new isolated Chromium profile. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const root=path.resolve(__dirname,'../../..');
const output=path.resolve(process.argv[2]||path.join(os.tmpdir(),'yingzuo-fe05-host-evidence'));

async function run() {
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-fe05-host-'));
  const extension=path.join(temp,'extension');
  const profile=path.join(temp,'profile');
  await fs.mkdir(output,{recursive:true});
  await fs.cp(path.join(root,'dist/extension'),extension,{recursive:true});
  const manifestPath=path.join(extension,'manifest.json');
  const manifest=JSON.parse(await fs.readFile(manifestPath,'utf8'));
  manifest.permissions=manifest.permissions.filter(permission=>permission!=='nativeMessaging');
  manifest.host_permissions=[];
  manifest.content_scripts=[];
  await fs.writeFile(manifestPath,JSON.stringify(manifest));
  const extensionId=(await fs.readFile(path.join(root,'extension-id.txt'),'utf8')).trim();
  const url='chrome-extension://'+extensionId+'/index.html?standalone=1';
  const summary={scope:'built extension and real service; isolated synthetic data',checks:[],pageErrors:[]};
  let browser;
  async function launch() {
    browser=await chromium.launchPersistentContext(profile,{headless:true,executablePath:process.env.CHROMIUM_PATH,
      viewport:{width:1440,height:980},args:['--disable-background-networking','--disable-sync','--no-first-run',
        '--proxy-server=http://127.0.0.1:9','--disable-extensions-except='+extension,'--load-extension='+extension]});
    await browser.route(/^https?:\/\//,request=>request.abort());
    summary.browser=browser.browser().version();
    const tab=await browser.newPage();
    tab.on('pageerror',error=>summary.pageErrors.push(error.message));
    await tab.goto(url);
    await tab.getByRole('button',{name:'人像风格预览',exact:true}).waitFor();
    return tab;
  }
  let page;
  const raw=(op,args={})=>page.evaluate(msg=>chrome.runtime.sendMessage({portraitStudio:1,...msg}),{op,...args});
  async function rpc(op,args={}){
    const result=await raw(op,args);
    if(!result?.ok)throw new Error(op+' · '+result?.error);
    return result.data;
  }
  async function inspect({picked=[],mode='full'}={}){
    const directory=await rpc('portraitLook.open',{schema:2});
    const look=directory.looks[0];
    assert(look);
    return rpc('portraitLook.inspect',{schema:2,choice:{creationKey:directory.creationKey,look:{id:look.id,revision:look.revision},picked,mode}});
  }
  async function seed(label){
    const asset=await page.evaluate(async name=>{
      const canvas=document.createElement('canvas');
      canvas.width=120;canvas.height=90;
      const ctx=canvas.getContext('2d');ctx.fillStyle=name.endsWith('乙')?'#915b61':'#598877';ctx.fillRect(0,0,120,90);
      const response=await chrome.runtime.sendMessage({portraitStudio:1,op:'asset.add',name,setDraft:false,dataUrl:canvas.toDataURL()});
      if(!response.ok)throw new Error(response.error);
      return response.data.id;
    },label);
    const card=await rpc('card.save',{card:{name:label,description:'',sourceIds:[asset],mainSourceId:asset,referenceAssetIds:[asset]}});
    const old=await rpc('state');
    await rpc('prefs.save',{prefs:{quick:{characterId:card.id,mode:'prompt',count:1,batch:'variants',ratio:'1:1'}}});
    const prompt='保留手写正文 · '+label;
    const draft=await rpc('draft.save',{expectedDraft:old.draft,prompt,
      inputs:{identity:true,source:false,recipe:true,decompose:false,white:false,sketch:false}});
    assert.equal(draft.saved,true);
    return prompt;
  }
  const button=(root,name)=>root.getByRole('button',{name,exact:true});
  const lookPanel=()=>page.getByRole('dialog',{name:'人像风格预览',exact:true});
  const shot=name=>page.screenshot({path:path.join(output,name+'.png'),animations:'disabled'});
  async function openLook(){
    await button(page,'人像风格预览').click();
    const panel=lookPanel();
    await panel.getByText('里程碑 B · 采用与回执',{exact:true}).waitFor();
    return panel;
  }
  async function recordTransport() {
    await page.evaluate(()=>{
      const send=chrome.runtime.sendMessage.bind(chrome.runtime);
      window.fe05Transport={writes:[],checks:[],dropNext:false};
      Object.defineProperty(chrome.runtime,'sendMessage',{configurable:true,value:async (...args)=>{
        const request=args[0];
        const log=window.fe05Transport;
        if(request?.op==='portraitLook.dispatch')log.writes.push(request.operation);
        if(request?.op==='portraitLook.check')log.checks.push({creationKey:request.creationKey,requestId:request.requestId});
        const response=await send(...args);
        if(request?.op==='portraitLook.dispatch'&&log.dropNext&&response?.ok&&response.data?.state==='applied'){
          log.dropNext=false;
          throw new Error('Isolated test dropped the reply after the backend committed');
        }
        return response;
      }});
    });
  }
  async function choose(panel,row){
    const prefix=row.owner==='camera_variation'?'相机变化':'摄影色彩';
    await panel.getByRole('checkbox',{name:prefix+' '+row.name,exact:true}).check();
    await panel.locator('.pl-body-state').getByText('候选正文',{exact:true}).waitFor();
    await button(panel,'检查并确认').click();
    return page.getByRole('dialog',{name:'确认采用人像风格',exact:true});
  }
  async function confirm(dialog){
    await button(dialog,'确认采用').evaluate(node=>{node.click();node.click();});
    await dialog.waitFor({state:'hidden'});
  }
  try {
    page=await launch();
    const preflight=await raw('portraitLook.open',{schema:2});
    if(!preflight.ok){
      await fs.writeFile(path.join(output,'preflight.json'),JSON.stringify({...summary,status:'blocked',error:preflight.error},null,2)+'\n');
      throw new Error('B service preflight · '+preflight.error);
    }
    assert.equal(preflight.data.schema,2);
    assert.equal(preflight.data.readOnly,false);
    assert.equal(preflight.data.features.lookGeneration,false);
    assert.equal((await rpc('portraitLook.open',{schema:1})).readOnly,true);

    const hand=await seed('联调人物甲');
    const start=await inspect();
    const creationKey=start.context.creationKey;
    const camera=start.differences.find(row=>row.source==='selection'&&row.owner==='camera_variation');
    const color=start.differences.find(row=>row.source==='selection'&&row.owner==='photographic_color');
    assert(camera&&color);
    const panel=await openLook();
    await recordTransport();
    const apply=await choose(panel,camera);
    const rowList=apply.getByRole('list',{name:'变更清单'});
    assert.equal(await rowList.getByRole('listitem').count(),2);
    await rowList.getByText('随主项确认',{exact:true}).waitFor();
    await rowList.getByText('3:4',{exact:true}).waitFor();
    await shot('confirmation-host');
    await confirm(apply);
    await panel.getByText('已采用',{exact:true}).waitFor();
    const afterCamera=await inspect();
    const first=afterCamera.receipts.find(receipt=>receipt.action==='apply');
    assert(first&&first.writes.some(row=>row.difference.source==='derived'));
    assert.equal(afterCamera.taskRatio,'3:4');
    assert(afterCamera.effective.some(item=>item.origin.kind==='look'&&item.origin.receiptId===first.id));
    assert.equal((await rpc('state')).draft.prompt,hand);
    assert.equal(await page.evaluate(()=>window.fe05Transport.writes.length),1);
    summary.checks.push('real grouped success, raw draft preserved, one dispatch for a repeated click');

    const applyColor=await choose(panel,color);
    await confirm(applyColor);
    await panel.getByText('2 份',{exact:true}).waitFor();
    const history=await inspect();
    const second=history.receipts.find(receipt=>receipt.action==='apply'&&receipt.id!==first.id);
    assert(second);
    assert(history.effective.some(item=>item.origin.kind==='look'&&item.origin.receiptId===second.id));
    await shot('receipts-host');
    await button(panel,'撤销回执 '+second.id).click();
    const undo=page.getByRole('dialog',{name:'确认撤销这份回执',exact:true});
    await button(undo,'撤销指定回执').click();
    await panel.getByText('已撤销',{exact:true}).waitFor();
    const undone=await inspect();
    assert(undone.receipts.some(receipt=>receipt.action==='undo'&&receipt.reverses===second.id));
    assert.equal(undone.taskRatio,'3:4');
    assert(undone.effective.some(item=>item.origin.kind==='look'&&item.origin.receiptId===first.id));
    assert(!(await rpc('state')).draft.inputs.parameters.some(block=>block.id==='photographic_color'));
    assert.equal((await rpc('state')).draft.prompt,hand);
    summary.checks.push('multiple durable receipts, independent owner origins and exact receipt undo');

    const colorAgain=await choose(panel,color);
    await page.evaluate(()=>{window.fe05Transport.dropNext=true;});
    await confirm(colorAgain);
    await panel.getByText('结果待核对',{exact:true}).waitFor();
    assert(await button(panel,'检查并确认').isDisabled());
    const original=await page.evaluate(()=>window.fe05Transport.writes.at(-1));
    assert.equal(original.creationKey,creationKey);
    await shot('unknown-host');
    await browser.close();
    browser=undefined;

    page=await launch();
    const differentHand=await seed('联调人物乙');
    const different=await inspect();
    assert.notEqual(different.context.creationKey,creationKey);
    const current=await openLook();
    await recordTransport();
    const unknown=current.getByRole('region',{name:'操作状态'}).filter({hasText:original.requestId});
    await unknown.getByText(/其他创作/).waitFor();
    await button(unknown,'核对原操作').click();
    await unknown.getByText('已采用',{exact:true}).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.fe05Transport.checks),[{creationKey,requestId:original.requestId}]);
    assert.deepEqual(await page.evaluate(()=>window.fe05Transport.writes),[]);
    assert.equal((await rpc('state')).draft.prompt,differentHand);
    const restored=await rpc('portraitLook.check',{schema:2,creationKey,requestId:original.requestId});
    assert.equal(restored.state,'applied');
    assert(!!restored.receiptId);
    summary.checks.push('dropped post-commit acknowledgement restored after restart and context switch; read exact request only');
    assert.deepEqual(summary.pageErrors,[]);
    for(const file of ['ui.js','background.js']){
      summary[file]=createHash('sha256').update(await fs.readFile(path.join(extension,file))).digest('hex');
    }
    await fs.writeFile(path.join(output,'host-results.json'),JSON.stringify(summary,null,2)+'\n');
    console.log(JSON.stringify(summary,null,2));
  } catch(error) {
    console.error(JSON.stringify(summary,null,2));
    throw error;
  } finally {
    await browser?.close();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
