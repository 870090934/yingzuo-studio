const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');

const root=path.resolve(__dirname,'..');
const owners={
  camera_variation:'相机变化',photographic_color:'摄影色彩',lighting:'光影',
  skin_surface:'肤质',female_body:'身材',image_quality:'画质',
};
const ids=['PS01','PS07','PS13','PS19','PS25','PS31','PS37','PS43'];
const button=(within,name)=>within.getByRole('button',{name,exact:true});
const expectedRoundTrips=['portrait','technique','layout'];

async function run(){
  const tmp=await fs.realpath(os.tmpdir());
  const lease=await fs.mkdtemp(path.join(tmp,'yingzuo-catalog-'));
  const extension=path.join(lease,'extension');
  const out=process.argv[2]&&path.resolve(process.argv[2]);
  let browser;
  const evidence={cases:[]};
  try{
    if(out)await fs.mkdir(out,{recursive:true});
    await fs.cp(path.join(root,'dist/extension'),extension,{recursive:true});
    const target=path.join(extension,'manifest.json');
    const manifest=JSON.parse(await fs.readFile(target,'utf8'));
    manifest.permissions=manifest.permissions.filter(item=>item!=='nativeMessaging');
    manifest.host_permissions=[];
    manifest.content_scripts=[];
    await fs.writeFile(target,JSON.stringify(manifest));
    browser=await chromium.launchPersistentContext(path.join(lease,'profile'),{
      executablePath:process.env.CHROMIUM_PATH,headless:true,viewport:{width:1360,height:960},
      args:['--disable-background-networking','--disable-sync','--no-first-run','--proxy-server=http://127.0.0.1:9',
        '--disable-extensions-except='+extension,'--load-extension='+extension],
    });
    await browser.route(/^https?:\/\//,route=>route.abort());
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const id=(await fs.readFile(path.join(root,'extension-id.txt'),'utf8')).trim();
    await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
    const openButton=button(page,'人像风格预览');
    await openButton.waitFor();
    const rpc=(op,args={})=>page.evaluate(async request=>{
      const result=await chrome.runtime.sendMessage({portraitStudio:1,...request});
      if(!result?.ok)throw Error(result?.error||'RPC failed');
      return result.data;
    },{op,...args});
    const image=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');
      canvas.width=64;canvas.height=80;
      const context=canvas.getContext('2d');
      context.fillStyle='#92796c';context.fillRect(0,0,64,80);
      return canvas.toDataURL();
    });
    const asset=await rpc('asset.add',{dataUrl:image,name:'目录联调合成人物参考',setDraft:false});
    const card=await rpc('card.save',{card:{name:'目录联调人物',sourceIds:[asset.id],mainSourceId:asset.id,referenceAssetIds:[asset.id]}});
    await rpc('prefs.save',{prefs:{quick:{characterId:card.id,provider:'codex',mode:'prompt',ratio:'3:4',count:1,batch:'variants'}}});
    const before=await rpc('state');
    const anchors=['紫铜色燕尾外套','双层白袖口','一枚六角胸针','折扇握于左手','原眼妆'];
    const saved=await rpc('draft.save',{prompt:anchors.join('，'),expectedDraft:before.draft,
      inputs:{identity:true,recipe:true,source:false,white:false,decompose:false}});
    assert(saved.saved);
    await page.reload();
    const directory=await rpc('portraitLook.open',{schema:2});
    const looks=directory.looks.filter(look=>ids.includes(look.id));
    assert.deepEqual(looks.map(look=>look.id).sort(),ids);
    assert.deepEqual([...new Set(looks.map(look=>look.catalogKind))].sort(),[...expectedRoundTrips].sort());
    await openButton.click();
    const panel=page.getByRole('dialog',{name:'人像风格预览',exact:true});
    const entries=panel.locator('.pl-style');
    const feature=panel.locator('.pl-feature');
    const modes=panel.locator('.pl-body-state');
    const seen=new Set();
    let bodyGate=false;
    let check;
    async function choose(look){
      await entries.filter({hasText:look.title}).click();
      await feature.getByRole('heading',{name:look.title,exact:true}).waitFor();
    }
    const inspect=(look,picked=[])=>rpc('portraitLook.inspect',{schema:2,choice:{
      creationKey:directory.creationKey,look:{id:look.id,revision:look.revision},mode:'full',picked,
    }});
    for(const look of looks){
      await choose(look);
      assert(look.description&&look.scenarios?.length,look.id);
      await feature.getByText('适用场景',{exact:true}).waitFor();
      assert.equal(look.illustrations?.filter(i=>i.caption?.startsWith('视觉原理示意')).length,1,look.id);
      for(const illustration of look.illustrations){
        const img=feature.getByRole('img',{name:illustration.alt,exact:true});
        await img.scrollIntoViewIfNeeded();
        await page.waitForFunction(alt=>[...document.images].some(image=>image.alt===alt&&image.complete&&image.naturalWidth>0),illustration.alt);
        assert.ok(illustration.caption);
      }
      if(look.availability==='reference'){
        await modes.getByText('仅供参考，无生成正文',{exact:true}).waitFor();
        assert.equal(await panel.getByRole('checkbox').count(),0);
        assert.equal(await button(panel,'检查并确认').count(),0);
        continue;
      }
      const view=await inspect(look);
      for(const owner of new Set(view.differences.map(row=>row.owner))){
        await panel.getByRole('region',{name:owners[owner],exact:true}).waitFor();
        seen.add(owner);
      }
      const blockedBody=view.differences.find(row=>row.owner==='female_body'&&row.source==='selection'&&row.state==='unsupported');
      if(blockedBody){
        assert(blockedBody.reason?.message);
        assert(await panel.getByRole('checkbox',{name:owners.female_body+' '+blockedBody.name,exact:true}).isDisabled());
        await panel.getByText(blockedBody.reason.message,{exact:false}).first().waitFor();
        bodyGate=true;
      }
      if(!check&&look.catalogKind==='portrait'){
        for(const row of view.differences.filter(row=>row.source==='selection'&&row.state==='available')){
          const choice=await inspect(look,[row.id]);
          if(choice.approval&&choice.picked.length===1){
            check={look,row,choice};
            break;
          }
        }
      }
    }
    const additions=directory.looks.filter(look=>look.id.startsWith('PL-'));
    assert.equal(directory.looks.length,49);
    assert.equal(new Set(additions.map(look=>look.id)).size,41);
    const imported=require('../src/shared/portrait-look-photography.json');
    const families=directory.looks.reduce((map,look)=>look.family?map.set(look.family,(map.get(look.family)||0)+1):map,new Map());
    assert.deepEqual([...families.values()].sort(),Array(8).fill(6));
    assert.equal(directory.looks.filter(look=>!look.family)[0].id,'PS13');
    for(const look of additions){
      await choose(look);
      assert.equal(look.availability,imported.cards.find(c=>c.id===look.id).availability,look.title);
      const view=await inspect(look);
      assert(view.differences.some(row=>row.owner==='camera_variation'&&row.state==='available'),look.id);
      assert(!view.differences.some(row=>row.owner==='female_body'),look.id);
      if(look.researchCoordinate==='F07-02'){
        const chosen=view.differences.find(row=>row.owner==='camera_variation'&&row.state==='available');
        const confirmed=await inspect(look,[chosen.id]);
        assert(confirmed.approval);
        for(const body of [confirmed.full,confirmed.short]){
          for(const fact of anchors)assert(body.includes(fact),fact);
        }
        assert.deepEqual(confirmed.attachments.map(item=>item.asset.id),[asset.id]);
      }
      for(const illustration of look.illustrations??[]){
        await feature.getByRole('img',{name:illustration.alt,exact:true}).waitFor();
        await page.waitForFunction(alt=>[...document.images].some(img=>img.alt===alt&&img.complete&&img.naturalWidth>0),illustration.alt);
      }
      assert.deepEqual(look.referenceAssetIds,[]);
      assert(look.brief.full&&look.brief.short);
    }
    const signed=require('../collaboration/specifications/first-installable-candidate/content-be/card-changes.json');
    const revisedIds=signed.cards.filter(c=>c.decision!=='HOLD_P07').map(c=>c.id);
    assert.match(directory.looks.find(c=>c.id==='PS31').revision,/^1\./);
    for(const id of revisedIds){
      const look=directory.looks.find(item=>item.id===id);
      assert.match(look.revision,/^2\./);
      await choose(look);
      const expected=signed.cards.find(c=>c.id===id).after;
      if(expected.description)await feature.getByText(expected.description,{exact:true}).waitFor();
      assert.deepEqual(look.brief,{full:expected.expression.full,short:expected.expression.short});
      const brief=feature.locator('details').filter({has:page.getByText('拍摄简报 · 手动参考',{exact:true})});
      if(!await brief.evaluate(el=>el.open))await brief.locator('summary').click();
      for(const body of [look.brief.full,look.brief.short]){
        await brief.getByText(body,{exact:true}).waitFor();
        assert.doesNotMatch(body,/折叠扇原形|A 右手|燕尾外套|左襟原位/);
      }
      const old=await inspect({...look,revision:look.revision.replace(/^2\./,'1.')});
      assert.equal(old.stopReason?.code,'STALE_PLAN');
      assert(!old.approval);
      const pending=await inspect(look);
      const camera=pending.differences.find(row=>row.owner==='camera_variation'&&row.state==='available');
      assert.ok(camera,id);
      const candidate=await inspect(look,[camera.id]);
      assert.ok(candidate.approval);
      for(const body of [candidate.full,candidate.short]){
        for(const fact of anchors)assert.ok(body.includes(fact),id+' / '+fact);
        assert(!body.includes(look.brief.short)&&!body.includes(look.brief.full));
        assert.doesNotMatch(body,/A 右手|折叠扇原形|局部罩染|另行采用丝印|外颊薄色|薄釉/);
      }
      assert.deepEqual(candidate.attachments.map(item=>item.asset.id),[asset.id]);
    }
    evidence.cases.push({case:'五张回签手动简报两版、旧修订预览拒绝、当前左手道具与唯一附件',ids:revisedIds});
    evidence.cases.push({case:'逐卡预览和角色保护',ids:additions.map(look=>look.id)});
    const familyCards=directory.looks.filter(look=>look.family);
    if(familyCards.length){
      assert.equal(directory.looks.length,49);
      assert.equal(familyCards.length,48);
      assert.equal(new Set(familyCards.map(look=>look.researchCoordinate)).size,48);
      const families=[...new Set(familyCards.map(look=>look.family))];
      assert.equal(families.length,8);
      const familySelect=panel.getByRole('combobox',{name:'风格家族',exact:true});
      assert.equal(await familySelect.getByRole('option').count(),9);
      for(const name of families){
        await familySelect.selectOption(name);
        const matching=familyCards.filter(look=>look.family===name);
        assert.equal(await entries.count(),matching.length);
        for(const look of matching)assert.equal(await entries.filter({hasText:look.title}).count(),1);
        assert.equal(await entries.filter({hasText:looks.find(look=>look.id==='PS13').title}).count(),0);
      }
      await familySelect.selectOption('');
      const search=panel.getByRole('searchbox',{name:'搜索风格',exact:true});
      const target=familyCards.find(look=>look.description?.includes('镜像'));
      assert(target,'倒影卡应有可检索的镜像说明');
      assert(target.limitation,'倒影卡应有采用限制');
      for(const query of ['镜像',target.researchCoordinate.toLowerCase().replace('-','–'),
        target.limitation.split(/[。；，]/)[0]]){
        assert(query);
        await search.fill(query);
        assert.equal(await entries.filter({hasText:target.title}).count(),1);
      }
      await search.fill('');
      evidence.cases.push({case:'八家族筛选、镜像说明、限制和研究坐标搜索',families,coordinate:target.researchCoordinate});
    }
    assert.deepEqual([...seen].sort(),Object.keys(owners).sort());
    assert(bodyGate,'无女性身材模板时，至少有一条身材建议会显示阻断原因');
    evidence.cases.push({case:'正式八套、三类、六个专业模块',looks:looks.map(look=>({
      id:look.id,kind:look.catalogKind,availability:look.availability,illustrations:look.illustrations?.length??0,
    })),owners:[...seen],bodyGate});
    const category=panel.getByRole('combobox',{name:'风格分类',exact:true});
    await category.selectOption({label:'相册版式'});
    assert.equal(await entries.count(),1);
    await category.selectOption({label:'全部分类'});
    assert(check,'至少一个摄影参数可以单独采用');
    assert.deepEqual(check.choice.attachments.map(item=>item.asset.id),[asset.id]);
    await choose(check.look);
    await panel.getByRole('checkbox',{name:owners[check.row.owner]+' '+check.row.name,exact:true}).check();
    await modes.getByText('候选正文',{exact:true}).waitFor();
    await button(panel,'检查并确认').click();
    const confirmation=page.getByRole('dialog',{name:'确认采用人像风格',exact:true});
    const changes=confirmation.getByRole('list',{name:'变更清单',exact:true});
    assert.equal(await changes.getByRole('listitem').count(),check.choice.confirmationIds.length);
    await button(confirmation,'确认采用').click();
    await panel.getByText('已采用',{exact:true}).waitFor();
    const active=panel.locator('.pl-effective');
    await active.getByText('当前有效参数',{exact:true}).waitFor();
    const layout=looks.find(look=>look.id==='PS13');
    assert.equal(layout.availability,'reference');
    await choose(layout);
    await modes.getByText('仅供参考，无生成正文',{exact:true}).waitFor();
    await panel.getByText(/当前草稿已采用人像风格/).waitFor();
    await panel.getByRole('region',{name:'当前创作的操作回执',exact:true}).waitFor();
    await button(panel,'刷新预览').click();
    await active.getByText('当前有效参数',{exact:true}).waitFor();
    assert.equal((await rpc('state')).jobs.length,0);
    if(out)await page.screenshot({path:path.join(out,'layout-and-receipt.png'),animations:'disabled'});
    evidence.cases.push({case:'局部采用、浏览版式和历史均不入队',owner:check.row.owner,style:check.look.id});
    assert.deepEqual(errors,[]);
    if(out)await fs.writeFile(path.join(out,'catalog-results.json'),JSON.stringify(evidence,null,2)+'\n');
    console.log(JSON.stringify(evidence,null,2));
  }finally{
    await browser?.close();
    const verified=await fs.realpath(lease);
    if(path.dirname(verified)===tmp&&path.basename(verified).startsWith('yingzuo-catalog-')){
      await fs.rm(verified,{recursive:true,force:true,maxRetries:4,retryDelay:250});
    }
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
