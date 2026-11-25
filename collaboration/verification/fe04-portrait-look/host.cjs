/* Isolated extension profile. npm run build needs both FE04 and the Milestone A service. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const root=path.resolve(__dirname,'../../..');
const output=path.resolve(process.argv[2]||path.join(os.tmpdir(),'yingzuo-fe04-host-evidence'));
const digest=data=>createHash('sha256').update(data).digest('hex');

async function run() {
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-fe04-host-'));
  const extension=path.join(temp,'extension');
  await fs.mkdir(output,{recursive:true});
  await fs.cp(path.join(root,'dist','extension'),extension,{recursive:true});
  const manifestPath=path.join(extension,'manifest.json');
  const manifest=JSON.parse(await fs.readFile(manifestPath,'utf8'));
  manifest.permissions=manifest.permissions.filter(permission=>permission!=='nativeMessaging');
  manifest.host_permissions=[];
  manifest.content_scripts=[];
  await fs.writeFile(manifestPath,JSON.stringify(manifest));
  const id=(await fs.readFile(path.join(root,'extension-id.txt'),'utf8')).trim();
  const url='chrome-extension://'+id+'/index.html?standalone=1';
  const browser=await chromium.launchPersistentContext(path.join(temp,'profile'),{
    headless:true,executablePath:process.env.CHROMIUM_PATH,viewport:{width:1440,height:950},
    args:['--disable-background-networking','--disable-sync','--no-first-run','--proxy-server=http://127.0.0.1:9',
      '--disable-extensions-except='+extension,'--load-extension='+extension],
  });
  try {
    await browser.route(/^https?:\/\//,route=>route.abort());
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(url);
    await page.getByRole('button',{name:'人像风格预览',exact:true}).waitFor();
    const callRaw=(op,args={})=>page.evaluate(
      msg=>chrome.runtime.sendMessage({portraitStudio:1,...msg}),{op,...args},
    );
    async function call(op,args={}) {
      const result=await callRaw(op,args);
      if (!result.ok) throw new Error(op+' · '+result.error);
      return result.data;
    }
    const initial=await callRaw('portraitLook.open',{schema:1});
    if (!initial.ok) {
      const pending={scope:'unmodified extension RPC, separated profile, no synthetic reads injected',status:'blocked',
        operation:'portraitLook.open',error:initial.error};
      await fs.writeFile(path.join(output,'preflight.json'),JSON.stringify(pending,null,2)+'\n');
      throw new Error('Milestone A service preflight · '+initial.error);
    }
    assert.equal(initial.data.readOnly,true);
    assert.deepEqual([...initial.data.operations].sort(),['inspect','open']);
    assert.equal(initial.data.context.person,null);
    assert.equal(initial.data.stopReason.code,'SCOPE_UNSUPPORTED');
    const seed=await page.evaluate(async()=>{
      const canvas=document.createElement('canvas');
      canvas.width=128;canvas.height=96;
      const image=canvas.getContext('2d');
      async function send(op,args){
        const result=await chrome.runtime.sendMessage({portraitStudio:1,op,...args});
        if(!result.ok) throw new Error(op+' · '+result.error);
        return result.data;
      }
      const asset=async(name,color)=>{
        image.fillStyle=color;
        image.fillRect(0,0,128,96);
        return (await send('asset.add',{dataUrl:canvas.toDataURL(),name,setDraft:false})).id;
      };
      const source=await asset('FE04 联调样片','#607a89');
      const identity=await asset('FE04 联调人物参考','#977477');
      const card=await send('card.save',{card:{name:'FE04 联调人物',description:'',sourceIds:[identity],mainSourceId:identity,referenceAssetIds:[identity]}});
      const old=await send('state',{});
      await send('prefs.save',{prefs:{quick:{characterId:card.id,mode:'reference',count:1,ratio:'1:1'}}});
      const draft=await send('draft.save',{expectedDraft:old.draft,sourceId:source,prompt:'  保留联调手写正文。\n\n  不覆盖现有文本。  ',
        inputs:{identity:true,source:true,recipe:true,decompose:false,white:false,sketch:false}});
      if(draft.saved===false) throw Error('Failed to seed the isolated draft');
      return {source,identity};
    });
    const captureState=async()=>{
      const state=await call('state');
      return {draft:state.draft,prefs:state.prefs,cards:state.cards,assets:state.assets, jobs:state.jobs,creations:state.creations,
        parameters:await call('parameters.list'),colorRevision:state.colorRevision};
    };
    const before=await captureState();
    assert.notEqual(seed.source,seed.identity);
    const directory=await call('portraitLook.open',{schema:1});
    assert.equal(directory.context.person?.displayName,'FE04 联调人物');
    assert(directory.context.references.some(slot=>slot.asset.id===seed.identity));
    const look=directory.looks[0];
    assert(look,'A service returned an empty catalog despite available owner libraries');
    const request={schema:1,choice:{creationKey:directory.creationKey,look:{id:look.id,revision:look.revision},picked:[],mode:'full'}};
    const draft=await call('portraitLook.inspect',request);
    assert.equal(draft.bodyState,'current');
    assert.equal(draft.taskRatio,'1:1');
    const camera=draft.differences.find(row=>row.source==='selection'&&row.owner==='camera_variation');
    const color=draft.differences.find(row=>row.source==='selection'&&row.owner==='photographic_color');
    assert(camera&&color,'Both real owners must have a visible primary choice');
    const preview=mode=>call('portraitLook.inspect',{...request,choice:{...request.choice,mode,picked:[camera.id]}});
    const full=await preview('full');
    const short=await preview('short');
    assert.equal(full.bodyState,'candidate');
    assert.equal(short.bodyState,'candidate');
    assert.equal(full.taskRatio,'3:4');
    assert.deepEqual(full.picked,[camera.id]);
    const ratio=full.differences.find(row=>row.source==='derived'&&row.group===camera.group);
    assert(ratio&&full.confirmationIds.includes(ratio.id));
    assert.deepEqual([ratio.before.display,ratio.after.display],['1:1','3:4']);
    assert.deepEqual(full.attachments.map(slot=>slot.asset.id),[seed.source,seed.identity]);
    assert.deepEqual(short.attachments,full.attachments);
    const combined=await call('portraitLook.inspect',{...request,choice:{...request.choice,picked:[camera.id,color.id]}});
    assert.equal(combined.bodyState,'candidate');
    assert.notEqual(combined.full,combined.short);
    assert.equal(full.approval,undefined);
    assert.deepEqual(full.receipts,[]);
    const dlg=page.getByRole('dialog',{name:'人像风格预览'});
    await page.getByRole('button',{name:'人像风格预览',exact:true}).click();
    const raw=dlg.getByRole('region',{name:'正文原文'}).locator('pre');
    await raw.waitFor();
    assert.equal(await raw.textContent(),draft.full);
    await dlg.getByRole('checkbox',{name:'相机变化 '+camera.name,exact:true}).check();
    await dlg.locator('.pl-body-state').getByText('候选正文',{exact:true}).waitFor();
    assert.equal(await raw.textContent(),full.full);
    await dlg.locator('.modal-body').evaluate(node=>{node.scrollTop=0;});
    await page.screenshot({path:path.join(output,'desktop-candidate-host.png'),animations:'disabled'});
    await page.evaluate(()=>{
      const write=navigator.clipboard.writeText.bind(navigator.clipboard);
      Object.defineProperty(navigator.clipboard,'writeText',{value:async raw=>{
        window.fe04ClipboardArgument=raw;
        return write(raw);
      }});
    });
    const copy=async(label,expected)=>{
      await dlg.getByRole('button',{name:'复制正文',exact:true}).click();
      await dlg.getByText('已复制'+label+'正文。',{exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>window.fe04ClipboardArgument),expected);
    };
    await copy('完整',full.full);
    await dlg.getByRole('button',{name:'精简',exact:true}).click();
    await raw.waitFor();
    assert.equal(await raw.textContent(),short.short);
    await copy('精简',short.short);
    await page.setViewportSize({width:375,height:820});
    await dlg.getByRole('navigation',{name:'窄窗区域导航'}).getByRole('button',{name:'正文预览'}).click();
    await page.screenshot({path:path.join(output,'narrow-preview-host.png'),animations:'disabled'});
    assert.equal(await dlg.getByRole('button',{name:/采用|应用|撤销|核对原操作/}).count(),0);
    assert.deepEqual(await captureState(),before);
    await page.setViewportSize({width:1440,height:950});
    const [peer]=await Promise.all([
      browser.waitForEvent('page'),
      page.evaluate(url=>chrome.windows.create({url,type:'popup'}),url),
    ]);
    await peer.getByRole('button',{name:'人像风格预览',exact:true}).click();
    const peerDialog=peer.getByRole('dialog',{name:'人像风格预览'});
    await peerDialog.locator('.pl-body-state').getByText('当前正文',{exact:true}).waitFor();
    await peerDialog.getByRole('checkbox',{name:'摄影色彩 '+color.name,exact:true}).check();
    await peerDialog.locator('.pl-body-state').getByText('候选正文',{exact:true}).waitFor();
    assert.equal(await raw.textContent(),short.short);
    assert.deepEqual(await captureState(),before);

    const neutral={...before.draft,prompt:'保持中性色彩，保留手写正文。'};
    await peer.evaluate(async ({before,neutral})=>{
      const result=await chrome.runtime.sendMessage({portraitStudio:1,op:'draft.save',expectedDraft:before,...neutral});
      if(!result.ok||!result.data.saved)throw new Error('Failed to prepare a neutral test condition');
    },{before:before.draft,neutral});
    const afterSetup=await captureState();
    assert.equal(afterSetup.draft.prompt,neutral.prompt);
    const blocked=await call('portraitLook.inspect',{...request,choice:{...request.choice,picked:[camera.id,color.id],mode:'short'}});
    assert.equal(blocked.bodyState,'fallback');
    assert.equal(blocked.stopReason.code,'CONFLICT');
    assert.equal(blocked.taskRatio,'1:1');
    await page.bringToFront();
    const previewState=label=>dlg.locator('.pl-body-state').getByText(label,{exact:true});
    await previewState('候选正文').waitFor();
    await dlg.getByRole('checkbox',{name:'摄影色彩 '+color.name,exact:true}).check();
    await previewState('受阻 · 回退至当前有效正文').waitFor();
    assert.equal(await raw.textContent(),blocked.short);
    assert.equal(await dlg.getByText('画幅 1:1',{exact:true}).count(),1);
    await page.screenshot({path:path.join(output,'desktop-fallback-host.png'),animations:'disabled'});
    await dlg.getByRole('checkbox',{name:'摄影色彩 '+color.name,exact:true}).uncheck();
    await previewState('候选正文').waitFor();
    assert.equal(await dlg.getByText('画幅 3:4',{exact:true}).count(),1);
    const stale=await call('portraitLook.inspect',{...request,choice:{...request.choice,look:{...request.choice.look,revision:'obsolete'}}});
    assert.equal(stale.bodyState,'unavailable');
    assert.equal(stale.stopReason.code,'STALE_PLAN');
    assert.equal(stale.taskRatio,null);
    await dlg.getByRole('button',{name:'刷新预览',exact:true}).click();
    await previewState('候选正文').waitFor();
    assert.deepEqual(await captureState(),afterSetup);
    assert.deepEqual(errors,[]);
    await peer.close();
    const evidence={scope:'real A service and workbench with synthetic isolated draft',browser:browser.browser().version(),
      openOperations:directory.operations,checks:['real context/catalog','Camera and S02 primary differences','read-only grouped R02 ratio 3:4',
        'long/short exact DOM and clipboard argument','two independent extension windows','neutral-color conflict fallback and recovery','stale revision rejected, manual refresh','draft/configurator/cards/assets/jobs/prefs unchanged'],
      uiSha256:digest(await fs.readFile(path.join(extension,'ui.js'))),backgroundSha256:digest(await fs.readFile(path.join(extension,'background.js')))};
    await fs.writeFile(path.join(output,'host-results.json'),JSON.stringify(evidence,null,2)+'\n');
    console.log(evidence);
  } finally {
    await browser.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
