// Run with two built extension folders. Each card upgrades the same private profile across both starts.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const signedPackage=process.argv.includes('--signed-package');
const button=(scope,name)=>scope.getByRole('button',{name,exact:true});
const source=process.argv[2],candidate=process.argv[3];
assert.ok(source&&candidate,'Pass the old and current unpacked extension directories.');
const ids=['PL-F07-01','PL-F07-02','PS25','PS37','PS43','PS31'];
const idFile=path.resolve('extension-id.txt');
const text='本次摄影保留原衣装和左手持握。';
async function launch(tree,lease,profile){
  const ext=path.join(lease,'extension');
  await fs.cp(tree,ext,{recursive:true});
  const file=path.join(ext,'manifest.json');
  const manifest=JSON.parse(await fs.readFile(file,'utf8'));
  if(signedPackage){
    assert.ok(!manifest.permissions.includes('nativeMessaging')&&!manifest.host_permissions?.length&&!manifest.content_scripts?.length);
  }else{
    manifest.permissions=manifest.permissions.filter(x=>x!=='nativeMessaging');
    manifest.host_permissions=[];manifest.content_scripts=[];
    await fs.writeFile(file,JSON.stringify(manifest));
  }
  const ctx=await chromium.launchPersistentContext(profile,{headless:true,executablePath:process.env.CHROMIUM_PATH,
    args:['--disable-sync','--disable-background-networking','--no-first-run','--proxy-server=http://127.0.0.1:9','--disable-extensions-except='+ext,'--load-extension='+ext]});
  try{
    await ctx.route(/^https?:/,r=>r.abort());
    const page=await ctx.newPage();const id=(await fs.readFile(idFile,'utf8')).trim();
    await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
    await page.getByRole('button',{name:'人像风格预览',exact:true}).waitFor();
    const rpc=(op,payload={})=>page.evaluate(async message=>{
      const resp=await chrome.runtime.sendMessage({portraitStudio:1,...message});
      if(!resp?.ok)throw Error(resp?.error||'RPC failed');
      return resp.data;
    },{op,...payload});
    if(signedPackage)assert.equal(await page.evaluate(()=>chrome.runtime.getManifest().version),manifest.version);
    return {ctx,rpc,page};
  }catch(error){await ctx.close();throw error;}
}
async function run(){
  const tmp=await fs.realpath(os.tmpdir()),lease=await fs.mkdtemp(path.join(tmp,'be-upgrade-')),results=[];
  let browser;
  try{
    for(const id of ids){
      const profile=path.join(lease,'profile-'+id);
      browser=await launch(source,lease,profile);
      let {rpc}=browser;
      const dataUrl='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOor68HAAL+AX66JXAlAAAAAElFTkSuQmCC';
      const a=await rpc('asset.add',{dataUrl,name:'合成单像素',setDraft:false});
      const card=await rpc('card.save',{card:{name:'合成验收人物',sourceIds:[a.id],mainSourceId:a.id,referenceAssetIds:[a.id]}});
      await rpc('prefs.save',{prefs:{quick:{characterId:card.id,provider:'codex',mode:'prompt',ratio:'1:1',count:1,batch:'variants'}}});
      const before=await rpc('state');
      assert.ok((await rpc('draft.save',{prompt:text,expectedDraft:before.draft,inputs:{identity:true,recipe:true,source:false,white:false,decompose:false}})).saved);
      const dir=await rpc('portraitLook.open',{schema:2}),old=dir.looks.find(c=>c.id===id),creationKey=dir.creationKey;
      assert.match(old.revision,/^1\./);
      const choice={creationKey,look:{id,revision:old.revision},mode:id==='PS37'?'short':'full',picked:[]};
      const inspect=()=>rpc('portraitLook.inspect',{schema:2,choice});
      const row=(await inspect()).differences.find(d=>d.owner==='image_quality'&&d.source==='selection'&&!d.reason);
      assert.ok(row);choice.picked=[row.id];
      let receiptId;
      if(signedPackage){
        const page=browser.page;
        await page.reload();
        await button(page,'人像风格预览').click();
        const panel=page.getByRole('dialog',{name:'人像风格预览',exact:true});
        await panel.locator('.pl-style').filter({hasText:old.title}).click();
        await button(panel,choice.mode==='short'?'精简':'完整').click();
        await panel.getByRole('checkbox',{name:'画质 '+row.name,exact:true}).check();
        await button(panel,'检查并确认').click();
        await button(page.getByRole('dialog',{name:'确认采用人像风格'}),'确认采用').click();
        await panel.getByText('已采用',{exact:true}).waitFor();
        const history=await rpc('portraitLook.history',{schema:2,creationKey});
        const receipt=history.receipts.find(r=>r.action==='apply');
        assert.equal(receipt.mode,choice.mode);
        receiptId=receipt.id;
      }else{
        const approved=await inspect();
        const operation=await rpc('portraitLook.dispatch',{schema:2,operation:{creationKey,action:'apply',approval:approved.approval,requestId:'before-'+id}});
        assert.equal(operation.state,'applied');receiptId=operation.receiptId;
      }
      const generation=async()=>{
        const state=await rpc('state');
        return rpc('portraitLook.generationPreview',{schema:1,request:{kind:'generate',inputs:state.draft.inputs,prompt:state.draft.prompt}});
      };
      const frozen=(await generation()).frozen;
      assert.deepEqual(frozen.attachments.map(s=>s.asset.id),[a.id]);assert.ok(frozen.selectedText.includes(text));
      await browser.ctx.close();browser=null;
      // The two unpacked builds can share a manifest version. Preserve the disposable worker cache
      // outside the profile so Chromium loads the candidate JS; storage and IndexedDB stay in place.
      const sw=path.join(profile,'Default','Service Worker');
      await fs.rename(sw,path.join(lease,'old-worker-cache-'+id));
      browser=await launch(candidate,lease,profile);rpc=browser.rpc;
      const now=await rpc('portraitLook.open',{schema:2});
      assert.equal(now.looks.length,49);assert.equal(now.creationKey,creationKey);
      const current=now.looks.find(c=>c.id===id);assert.match(current.revision,id==='PS31'?/^1\./:/^2\./);
      choice.picked=[];const stale=await inspect();
      assert.equal(stale.stopReason?.code,id==='PS31'?undefined:'STALE_PLAN');assert.ok(!stale.approval);
      let generationReport;
      try{assert.deepEqual((await generation()).frozen,frozen);generationReport='same-frozen-values';}
      catch(error){generationReport=error.message;}
      const history=await rpc('portraitLook.history',{schema:2,creationKey});
      let undo,secondUndo,captured=false;
      if(signedPackage){
        const page=browser.page;
        await button(page,'生成').click();
        const dialog=page.getByRole('dialog',{name:'确认人像风格生成',exact:true});
        await dialog.waitFor();
        assert.equal(await dialog.locator('pre').first().textContent(),frozen.selectedText);
        await dialog.getByText('风格修订 '+old.revision,{exact:true}).first().waitFor();
        assert.ok((await dialog.textContent()).includes(receiptId));
        if(process.argv.includes('--capture-submit')){
          // Capture only this page's final job.create at its outbound boundary. All preview and
          // receipt operations use the real service worker. Returning [] never creates a job.
          await page.evaluate(()=>{
            const runtime=chrome.runtime,real=runtime.sendMessage.bind(runtime);
            runtime.sendMessage=(...args)=>{
              if(args[0]?.op!=='job.create')return real(...args);
              window.__beCaptured??=[];window.__beCaptured.push(structuredClone(args[0]));
              return Promise.resolve({ok:true,data:[]});
            };
          });
          await button(dialog,'确认生成').click();
          await page.waitForFunction(()=>window.__beCaptured?.length===1);
          const call=await page.evaluate(()=>window.__beCaptured[0]);
          assert.deepEqual(call.lookBinding,(await generation()).binding);
          assert.equal(call.request.kind,'generate');
          assert.equal(call.request.prompt,text);
          assert.ok(call.request.inputs.identity);
          captured=true;
        }else await button(dialog,'返回工作台').click();
        await button(page,'人像风格预览').click();
        const panel=page.getByRole('dialog',{name:'人像风格预览',exact:true});
        await panel.locator('.pl-style').filter({hasText:current.title}).click();
        const feature=panel.locator('.pl-feature');
        await feature.getByText(current.description,{exact:true}).waitFor();
        const brief=feature.locator('details').filter({has:page.getByText('拍摄简报 · 手动参考',{exact:true})});
        if(!await brief.evaluate(el=>el.open))await brief.locator('summary').click();
        const spec=require('../../specifications/first-installable-candidate/content-be/card-changes.json').cards.find(c=>c.id===id);
        const expected=id==='PS31'?spec.preserve.expression:spec.after.expression;
        for(const body of [expected.full,expected.short])await brief.getByText(body,{exact:true}).waitFor();
        await button(panel,'撤销回执 '+receiptId).click();
        await button(page.getByRole('dialog',{name:'确认撤销这份回执'}),'撤销指定回执').click();
        await panel.getByText('已撤销',{exact:true}).waitFor();
        assert.equal(await button(panel,'撤销回执 '+receiptId).count(),0);
        const h=await rpc('portraitLook.history',{schema:2,creationKey});
        assert.ok(h.receipts.some(r=>r.action==='undo'&&r.reverses===receiptId));
        undo={state:'undone'};
        const again=await rpc('portraitLook.dispatch',{schema:2,operation:{creationKey,action:'undo',receiptId,requestId:'second-'+id}});
        assert.ok(['blocked','expired'].includes(again.state));secondUndo=again.state;
      }else undo=await rpc('portraitLook.dispatch',{schema:2,operation:{creationKey,action:'undo',receiptId,requestId:'after-'+id}});
      assert.equal((await rpc('state')).jobs.length,0);
      results.push({id,mode:choice.mode,captured,uiPreview:signedPackage,secondUndo,generation:generationReport,oldCanUndo:history.receipts.find(r=>r.id===receiptId).canUndo,undo:undo.state,reason:undo.reason?.code??null});
      await browser.ctx.close();browser=null;
    }
    console.log(JSON.stringify(results,null,2));
    assert.ok(results.every(r=>r.generation==='same-frozen-values'&&r.oldCanUndo&&r.undo==='undone'),'upgrade must preserve all six confirmed receipts');
  }finally{
    await browser?.ctx.close();
    const real=await fs.realpath(lease);
    if(path.dirname(real)===tmp&&path.basename(real).startsWith('be-upgrade-'))await fs.rm(real,{recursive:true,force:true,maxRetries:4,retryDelay:250});
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
