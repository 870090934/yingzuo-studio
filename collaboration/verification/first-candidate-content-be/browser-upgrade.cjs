// Run with two built extension folders. Each card upgrades the same private profile across both starts.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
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
  manifest.permissions=manifest.permissions.filter(x=>x!=='nativeMessaging');
  manifest.host_permissions=[];manifest.content_scripts=[];
  await fs.writeFile(file,JSON.stringify(manifest));
  const ctx=await chromium.launchPersistentContext(profile,{headless:true,executablePath:process.env.CHROMIUM_PATH,
    args:['--disable-sync','--disable-background-networking','--no-first-run','--proxy-server=http://127.0.0.1:9','--disable-extensions-except='+ext,'--load-extension='+ext]});
  try{
    await ctx.route(/^https?:/,r=>r.abort());
    let page=await ctx.newPage();const id=(await fs.readFile(idFile,'utf8')).trim();
    await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
    await page.getByRole('button',{name:'人像风格预览',exact:true}).waitFor();
    const rpc=(op,payload={})=>page.evaluate(async message=>{
      const resp=await chrome.runtime.sendMessage({portraitStudio:1,...message});
      if(!resp?.ok)throw Error(resp?.error||'RPC failed');
      return resp.data;
    },{op,...payload});
    return {ctx,rpc};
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
      const approved=await inspect();
      const {state,receiptId}=await rpc('portraitLook.dispatch',{schema:2,operation:{creationKey,action:'apply',approval:approved.approval,requestId:'before-'+id}});
      assert.equal(state,'applied');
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
      const undo=await rpc('portraitLook.dispatch',{schema:2,operation:{creationKey,action:'undo',receiptId,requestId:'after-'+id}});
      assert.equal((await rpc('state')).jobs.length,0);
      results.push({id,generation:generationReport,oldCanUndo:history.receipts.find(r=>r.id===receiptId).canUndo,undo:undo.state,reason:undo.reason?.code??null});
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
