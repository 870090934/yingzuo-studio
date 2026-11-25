const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const {enableLocalCapture}=require('./capture.cjs');
const root=path.resolve(__dirname,'../../..');
const output=path.resolve(process.argv[2]||path.join(os.tmpdir(),'yingzuo-fe06-evidence'));

const button=(root,name)=>root.getByRole('button',{name,exact:true});

async function run(){
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-fe06-'));
  const extension=path.join(temp,'extension');
  await fs.mkdir(output,{recursive:true});
  await fs.cp(path.join(root,'dist/extension'),extension,{recursive:true});
  await enableLocalCapture(extension);
  const id=(await fs.readFile(path.join(root,'extension-id.txt'),'utf8')).trim();
  const evidence={scope:'真实工作台、RPC、任务队列及作品存储；浏览器临时资料；通道只捕获请求并返回固定合成样图',cases:[],pageErrors:[],network:[]};
  const browser=await chromium.launchPersistentContext(path.join(temp,'profile'),{
    executablePath:process.env.CHROMIUM_PATH,headless:true,viewport:{width:1340,height:1000},
    args:['--disable-background-networking','--disable-sync','--no-first-run','--proxy-server=http://127.0.0.1:9',
      '--disable-extensions-except='+extension,'--load-extension='+extension],
  });
  try{
    await browser.route(/^https?:\/\//,route=>{
      evidence.network.push(new URL(route.request().url()).origin);
      return route.abort();
    });
    evidence.browser=browser.browser().version();
    const page=await browser.newPage();
    page.on('pageerror',error=>evidence.pageErrors.push(error.message));
    const shot=name=>page.screenshot({path:path.join(output,name+'.png'),animations:'disabled'});
    await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
    await button(page,'人像风格预览').waitFor();
    const worker=browser.serviceWorkers().find(worker=>worker.url().includes('fe06-capture-worker.js'));
    assert(worker,'isolated capture worker must be installed');
    async function rpc(op,args={}){
      const result=await page.evaluate(message=>chrome.runtime.sendMessage({portraitStudio:1,...message}),{op,...args});
      if(!result.ok)throw Error(op+' · '+result.error);
      return result.data;
    }
    async function findJob(predicate){
      const deadline=Date.now()+20000;
      while(Date.now()<deadline){
        const job=(await rpc('state')).jobs.find(predicate);
        if(job?.status==='done')return job;
        if(job&&['failed','cancelled','interrupted'].includes(job.status))throw new Error(job.error||job.stage);
        await new Promise(resolve=>setTimeout(resolve,100));
      }
      throw new Error('Waiting for the browser queue timed out');
    }
    const marker='FE06 LOCAL CAPTURE · 普通创作';
    await rpc('prefs.save',{prefs:{quick:{mode:'prompt',provider:'codex',count:1,ratio:'3:4',batch:'variants'}}});
    const seed=await rpc('state');
    const save=await rpc('draft.save',{expectedDraft:seed.draft,prompt:'',inputs:{identity:false,source:false,recipe:true,decompose:false,white:false}});
    assert(save.saved);
    await page.reload();
    await page.getByRole('textbox',{name:'创作提示词'}).fill(marker);
    await button(page,'生成').click();
    const ordinary=await findJob(job=>job.snapshot.prompt===marker);
    const ordinaryCapture=await worker.evaluate(()=>globalThis.fe06Captures[0]);
    assert.equal(ordinaryCapture.jobId,ordinary.nativeId);
    assert(ordinaryCapture.prompt.includes(marker));
    const afterOrdinary=await rpc('state');
    const ordinaryWork=afterOrdinary.creations.find(creation=>creation.jobId===ordinary.id);
    assert(ordinaryWork,'fixture image must be saved through the real workbench');
    const ordinaryAsset=afterOrdinary.assets.find(asset=>asset.id===ordinaryWork.assetId);
    await button(page,'查看作品：'+ordinaryAsset.name).click();
    const ordinaryRecord=page.getByRole('dialog',{name:'作品与创作记录',exact:true});
    await ordinaryRecord.getByText('实际提示词',{exact:true}).waitFor();
    await shot('ordinary-work-record');
    await button(ordinaryRecord,'关闭').click();
    evidence.cases.push({name:'普通创作 · 现有生成按钮',ratio:ordinaryCapture.ratio,images:ordinaryCapture.images.length,localFixtureSaved:true,screenshot:'ordinary-work-record.png'});

    const lookMarker='FE06 LOCAL CAPTURE · 人像风格';
    const referenceImage=color=>page.evaluate(color=>{
      const canvas=document.createElement('canvas');
      canvas.width=96;
      canvas.height=96;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle=color;
      ctx.fillRect(0,0,96,96);
      return canvas.toDataURL();
    },color);
    const personAsset=await rpc('asset.add',{name:'隔离测试人物参考',dataUrl:await referenceImage('#a68876'),setDraft:false});
    const source=await rpc('asset.add',{name:'隔离测试构图样片',dataUrl:await referenceImage('#637f89'),setDraft:false});
    const person=await rpc('card.save',{card:{name:'隔离测试人物',sourceIds:[personAsset.id],mainSourceId:personAsset.id,referenceAssetIds:[personAsset.id]}});
    await rpc('prefs.save',{prefs:{quick:{characterId:person.id}}});
    const before=await rpc('state');
    const lookSeed=await rpc('draft.save',{expectedDraft:before.draft,prompt:lookMarker,sourceId:source.id,
      inputs:{identity:true,source:true,recipe:true,decompose:false,white:false}});
    assert(lookSeed.saved);
    await page.reload();
    const dir=await rpc('portraitLook.open',{schema:2});
    const look=dir.looks[0];
    assert(look,'the built library exposes the PortraitLook integration entry');
    const current=await rpc('portraitLook.inspect',{schema:2,choice:{
      creationKey:dir.creationKey,look:{id:look.id,revision:look.revision},picked:[],mode:'full',
    }});
    const camera=current.differences.find(row=>row.source==='selection'&&row.owner==='camera_variation');
    assert(camera);
    await button(page,'人像风格预览').click();
    const panel=page.getByRole('dialog',{name:'人像风格预览',exact:true});
    await button(panel,'精简').click();
    await panel.getByRole('checkbox',{name:'相机变化 '+camera.name,exact:true}).check();
    await panel.locator('.pl-body-state').getByText('候选正文',{exact:true}).waitFor();
    assert.equal((await worker.evaluate(()=>globalThis.fe06Captures)).length,1,'preview cannot submit a generation request');
    await button(panel,'检查并确认').click();
    const approval=page.getByRole('dialog',{name:'确认采用人像风格',exact:true});
    await button(approval,'确认采用').click();
    await approval.waitFor({state:'hidden'});
    await panel.getByText('已采用',{exact:true}).waitFor();
    assert.equal((await worker.evaluate(()=>globalThis.fe06Captures)).length,1,'adoption cannot submit a generation request');
    evidence.cases.push({name:'采用与生成是独立操作 · 仅发送原有采用请求'});

    assert.deepEqual(evidence.pageErrors,[]);
    assert.deepEqual(evidence.network,[]);
  }finally{
    await fs.writeFile(path.join(output,'results.json'),JSON.stringify(evidence,null,2)+'\n');
    await browser.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
