/* Build the selected checkout with npm run build before using this probe. */
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const [phase = 'after', checkout = process.cwd(), destination] = process.argv.slice(2);
assert(['before', 'after'].includes(phase), 'Expected before or after');
const root = path.resolve(checkout);
const output = path.resolve(destination || path.join(os.tmpdir(), 'yingzuo-fe02-evidence'));
const base = '409e7c39e34d990653bb12a5e8b753d386678f45';
const git = args => execFileSync('git', args, {cwd:root, encoding:'utf8'}).trim();
const evidence = {
  phase, base, checkoutHead:git(['rev-parse','HEAD']), browser:'',
  standalone:[], layouts:[], libraries:[], paths:[], pageErrors:[], externalRequests:[]
};

async function run() {
  if (phase === 'before') {
    assert.equal(evidence.checkoutHead,base);
    assert.equal(git(['status','--porcelain','--','src']),'');
  } else {
    git(['merge-base','--is-ancestor',base,'HEAD']);
  }
  await fs.mkdir(output,{recursive:true});
  const temp = await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-fe02-browser-'));
  let context;
  try {
    const extension = path.join(temp,'extension');
    await fs.cp(path.join(root,'dist/extension'),extension,{recursive:true});
    const manifestFile = path.join(extension,'manifest.json');
    const manifest = JSON.parse(await fs.readFile(manifestFile,'utf8'));
    manifest.permissions = manifest.permissions.filter(name=>name!=='nativeMessaging');
    manifest.host_permissions = [];
    manifest.content_scripts = [];
    manifest.content_security_policy.extension_pages += "; connect-src 'self'";
    await fs.writeFile(manifestFile,JSON.stringify(manifest));
    evidence.uiSha256 = createHash('sha256').update(await fs.readFile(path.join(extension,'ui.js'))).digest('hex');

    const id = (await fs.readFile(path.join(root,'extension-id.txt'),'utf8')).trim();
    const url = 'chrome-extension://'+id+'/index.html';
    context = await chromium.launchPersistentContext(path.join(temp,'profile'),{
      headless:true, executablePath:process.env.CHROMIUM_PATH, reducedMotion:'reduce',
      viewport:{width:1440,height:1000},
      args:['--disable-background-networking','--disable-sync','--no-first-run',
        '--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=<-loopback>',
        '--disable-extensions-except='+extension,'--load-extension='+extension]
    });
    evidence.browser = context.browser().version();
    await context.route(/^https?:/i, request => {
      evidence.externalRequests.push(request.request().url());
      return request.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    page.on('pageerror',err=>evidence.pageErrors.push(err.message));
    await page.goto(url);
    await page.getByLabel('创作提示词',{exact:true}).waitFor();
    const button = (where,name) => where.getByRole('button',{name,exact:true});
    const common = page.locator('dialog.modal[open]');
    const focused = locator => locator.evaluate(element=>document.activeElement===element);
    const focusTag = () => page.evaluate(()=>document.activeElement.tagName);
    const shot = name => page.screenshot({path:path.join(output,phase+'-'+name+'.png'),animations:'disabled'});
    const closeCurrent = dialog => dialog.locator(':scope > .modal-head').getByRole('button',{name:'关闭',exact:true}).click();
    const after = phase === 'after';

    for (const [trigger,title] of [['人物卡','人物卡'],['资产','资产库'],['方案库','方案库'],['添加样片参考','添加样片参考'],['任务中心','任务中心']]) {
      if (trigger==='任务中心') await button(page,'展开或收起任务队列').click();
      const opener = button(page,trigger);
      await opener.press('Enter');
      await common.getByRole('heading',{name:title,exact:true}).waitFor();
      const found = await page.getByRole('dialog',{name:title,exact:true}).count();
      assert.equal(found,after?1:0,title);
      if (trigger==='人物卡') {
        await shot('modal-open');
        await page.keyboard.press('Tab');
        assert(await common.evaluate(element=>element.contains(document.activeElement)));
        await page.keyboard.press('Shift+Tab');
        assert(await common.evaluate(element=>element.contains(document.activeElement)));
      }
      await page.keyboard.press('Escape');
      await common.waitFor({state:'hidden'});
      const escape = await focused(opener);
      const escapeFocus = await focusTag();
      assert.equal(escape,after,title);
      if (trigger==='人物卡') await shot('modal-return');
      await opener.click();
      await common.waitFor();
      await closeCurrent(common);
      await common.waitFor({state:'hidden'});
      const close = await focused(opener);
      const closeFocus = await focusTag();
      assert.equal(close,after,title);
      evidence.standalone.push({title,accessible:!!found,escape,escapeFocus,close,closeFocus});
    }

    if (after) {
      const workspaceFallback = page.locator('.studio-header .brand');
      const opener = button(page.getByRole('navigation',{name:'工作台导航'}),'人物卡');
      await opener.click();
      await common.waitFor();
      const detached = await opener.evaluateHandle(element=>{
        const marker=document.createComment('FE02 missing launcher');
        element.replaceWith(marker);
        return {element,marker};
      });
      await page.keyboard.press('Escape');
      await common.waitFor({state:'hidden'});
      assert(await focused(workspaceFallback));
      await detached.evaluate(({element,marker})=>marker.replaceWith(element));
      await detached.dispose();
      evidence.paths.push('removed launcher restores workbench focus');

      const assets = await page.evaluate(async ()=>{
        const items=[];
        const canvas=document.createElement('canvas');
        canvas.width=64;
        canvas.height=64;
        const context=canvas.getContext('2d');
        for(let i=0;i<16;i++){
          const name='FE02 合成样片 '+String(i).padStart(2,'0');
          context.fillStyle='hsl('+(i*21)+' 50% 50%)';
          context.fillRect(0,0,64,64);
          const dataUrl=canvas.toDataURL();
          const result=await chrome.runtime.sendMessage({portraitStudio:1,op:'asset.add',name,dataUrl,setDraft:false});
          if(!result.ok)throw Error(result.error);
          items.push({id:result.data.id,name});
        }
        return items;
      });
      const target=assets[0];
      await page.setViewportSize({width:570,height:820});
      const assetOpener=button(page.getByRole('navigation',{name:'工作台导航'}),'资产');
      await assetOpener.click();
      const assetLibrary=page.getByRole('dialog',{name:'资产库',exact:true});
      const assetBody=assetLibrary.locator('.modal-body');
      const search=assetLibrary.getByLabel('搜索资产');
      await search.fill('FE02 合成样片');
      await assetLibrary.getByLabel('图片类型').selectOption('source');
      const tile=assetLibrary.locator('[data-asset-id="'+target.id+'"]');
      const tileButton=tile.locator('button.image-button');
      await tile.locator('.asset-select input').check();
      const position=()=>tileButton.evaluate(element=>{
        const body=element.closest('.modal-body');
        return {scroll:body.scrollTop,offset:Math.round(element.getBoundingClientRect().top-body.getBoundingClientRect().top)};
      });
      for(const exit of ['escape','close','back']){
        await tileButton.scrollIntoViewIfNeeded();
        const prior=await position();
        assert(prior.scroll>0);
        await tileButton.press('Enter');
        const detail=page.getByRole('dialog',{name:'作品与创作记录',exact:true});
        const back=button(detail,'返回资产库');
        await detail.getByRole('heading',{name:target.name,exact:true}).waitFor();
        assert(await focused(back));
        if(exit==='escape')await page.keyboard.press('Escape');
        if(exit==='close')await closeCurrent(detail);
        if(exit==='back')await back.click();
        await assetLibrary.waitFor();
        assert(await focused(tileButton));
        assert.equal(await search.inputValue(),'FE02 合成样片');
        assert.equal(await assetLibrary.getByLabel('图片类型').inputValue(),'source');
        assert(await tile.locator('.asset-select input').isChecked());
        const resumed=await position();
        assert(Math.abs(resumed.offset-prior.offset)<=2,exit+' tile offset');
        assert(Math.abs(resumed.scroll-prior.scroll)<=2,exit+' scroll');
      }
      evidence.paths.push('asset detail Escape, close and back retain focus, filters, selection and scroll');

      await tileButton.press('Enter');
      const detail=page.getByRole('dialog',{name:'作品与创作记录',exact:true});
      const photo=detail.getByRole('img',{name:target.name,exact:true});
      await photo.press('Enter');
      const zoom=page.getByRole('dialog',{name:'图片放大预览'});
      await zoom.waitFor();
      assert(await detail.evaluate(element=>element.open));
      await page.keyboard.press('Escape');
      await zoom.waitFor({state:'hidden'});
      assert(await focused(photo));

      await button(detail,'色彩分析').click();
      const studio=page.locator('dialog.cs-dialog[open]');
      const source=studio.locator('.cs-source-strip button[aria-haspopup="dialog"]');
      await source.click();
      const nested=page.getByRole('dialog',{name:'从资产库选择样片',exact:true});
      await nested.waitFor();
      await shot('nested-modal');
      for(const exit of ['escape','close']){
        if(exit==='escape')await page.keyboard.press('Escape');
        else await closeCurrent(nested);
        await nested.waitFor({state:'hidden'});
        assert(await focused(source));
        assert(await studio.evaluate(element=>element.open));
        assert(await detail.evaluate(element=>element.open));
        if(exit==='escape')await source.click();
      }
      await source.click();
      await nested.waitFor();
      await source.evaluate(element=>{element.hidden=true;});
      await page.keyboard.press('Escape');
      await nested.waitFor({state:'hidden'});
      const studioClose=studio.locator('.cs-top > button');
      assert(await focused(studioClose));
      await source.evaluate(element=>{element.hidden=false;});
      await studioClose.click();
      await studio.waitFor({state:'hidden'});
      await button(detail,'返回资产库').click();
      await assetLibrary.waitFor();
      evidence.paths.push('asset image preview and Color Studio source picker close only their own layer');

      await tileButton.press('Enter');
      await detail.getByRole('heading',{name:target.name,exact:true}).waitFor();
      const removed=await page.evaluate(async id=>await chrome.runtime.sendMessage({
        portraitStudio:1,op:'asset.update',ids:[id],patch:{deletedAt:Date.now()}
      }),target.id);
      assert(removed.ok);
      await detail.getByText('此图片在回收站中').waitFor();
      await page.keyboard.press('Escape');
      await assetLibrary.waitFor();
      assert.equal(await tile.count(),0);
      assert(await focused(search));
      assert.equal(await assetBody.evaluate(element=>element.scrollTop),0);
      await closeCurrent(assetLibrary);
      assert(await focused(assetOpener));
      evidence.paths.push('asset filtered out during detail restores search, then returns to workbench opener');

      const mirror=await context.newPage();
      mirror.on('pageerror',error=>evidence.pageErrors.push(error.message));
      await mirror.goto(url);
      await mirror.getByLabel('创作提示词',{exact:true}).waitFor();
      const sampleOpener=button(page,'添加样片参考');
      await sampleOpener.click();
      const picker=page.getByRole('dialog',{name:'添加样片参考'});
      const first=assets[1],second=assets[2];
      const entry=name=>picker.getByRole('checkbox',{name:'同时选用 '+name,exact:true});
      for(const asset of [first,second])await entry(asset.name).check();
      await page.waitForFunction(async ({first,second})=>{
        const state=await chrome.runtime.sendMessage({portraitStudio:1,op:'state'});
        const draft=state.data.draft;
        return draft.sourceId===first.id&&draft.inputs?.source&&draft.inputs.extraSourceIds?.[0]===second.id;
      },{first,second});
      assert(await picker.evaluate(element=>element.open));
      await mirror.waitForFunction(()=>document.querySelector('input[aria-label="使用样片参考"]')?.checked&&
        !!document.querySelector('.additional-sources img'));
      await page.keyboard.press('Escape');
      await picker.waitFor({state:'hidden'});
      assert(await focused(sampleOpener));
      await sampleOpener.click();
      assert(await entry(first.name).isChecked());
      assert(await entry(second.name).isChecked());
      await closeCurrent(picker);
      await mirror.close();
      evidence.paths.push('PR19 saves and broadcasts ordered sample choices before the modal closes');
    }

    await page.setViewportSize({width:1440,height:1000});
    const launch=button(page,'摄影色彩');
    await launch.click();
    const config=page.locator('dialog.modal[open]');
    const navigation=config.getByRole('navigation',{name:'配置器区域导航'});
    const library=config.getByLabel('参数库',{exact:true});
    const modalBody=config.locator('.modal-body');
    const preview=config.getByLabel('参数提示词预览');
    const targetNames=[
      ['预设目录','预设目录'],['参数配置','参数配置'],['正文预览','提示词预览']
    ];
    const jump=async (label,title)=>{
      await button(navigation,label).press(label==='正文预览'?'Space':'Enter');
      const heading=config.getByRole('heading',{name:title,exact:true});
      assert(await focused(heading),title);
      const visibility=await heading.evaluate(element=>{
        const nav=element.closest('.vc-workspace').querySelector('.vc-navigation').getBoundingClientRect();
        const body=element.closest('.modal-body').getBoundingClientRect();
        const heading=element.getBoundingClientRect();
        return {width:innerWidth,navTop:nav.top,navBottom:nav.bottom,bodyTop:body.top,bodyBottom:body.bottom,headingTop:heading.top,headingBottom:heading.bottom,scroll:element.closest('.modal-body').scrollTop};
      });
      assert(visibility.navTop>=visibility.bodyTop-1&&visibility.navBottom<=visibility.headingTop+1&&visibility.headingBottom<=visibility.bodyBottom,title+' unobstructed '+JSON.stringify(visibility));
    };
    for(const [width,height] of [[375,800],[570,820],[970,720],[1024,720],[1440,1000]]){
      await page.setViewportSize({width,height});
      await modalBody.evaluate(element=>{element.scrollTop=0;});
      const size=await config.locator('.vc-columns').evaluate(element=>{
        const body=element.closest('.modal-body');
        return {columns:getComputedStyle(element).gridTemplateColumns.split(' ').length,
          pageWidth:document.documentElement.scrollWidth,bodyWidth:body.clientWidth,
          bodyScrollWidth:body.scrollWidth,bodyScrollHeight:body.scrollHeight};
      });
      const narrow=width<=970;
      assert.equal(size.columns,narrow?1:3);
      assert.equal(size.pageWidth,width);
      assert.equal(size.bodyScrollWidth,size.bodyWidth);
      assert.equal(await navigation.isVisible(),after&&narrow);
      if([570,1440].includes(width))await shot('config-'+width);
      if(after&&narrow){
        for(const [label,title] of targetNames)await jump(label,title);
        assert((await preview.boundingBox()).y<height);
        if([375,570].includes(width))await shot('preview-'+width);
        await page.keyboard.press('Tab');
        assert(await focused(button(config,'完整')), 'Tab from preview heading enters its controls');
      }
      evidence.layouts.push({width,height,...size,navigation:after&&narrow,keyboardTargets:after&&narrow?3:0});
    }

    if(after){
      await page.setViewportSize({width:570,height:820});
      const libraries=await library.locator('option').evaluateAll(options=>options.map(option=>option.value));
      assert.equal(libraries.length,6);
      for(const id of libraries){
        await library.selectOption(id);
        const [presetJump,parameterJump,previewJump]=targetNames;
        await jump(...presetJump);
        const quick=config.getByLabel('快捷组合预设',{exact:true});
        const shortcutOptions=await quick.locator('option:not([disabled])').evaluateAll(options=>options.map(option=>option.value));
        const preset=shortcutOptions[1]??shortcutOptions[0];
        await quick.selectOption(preset);
        const search=config.getByLabel('搜索预设');
        await search.fill(preset);
        const star=config.getByRole('button',{name:/^收藏 /});
        assert.equal(await star.count(),1);
        if(await star.getAttribute('aria-pressed')==='false')await star.click();
        const favorites=config.getByRole('checkbox',{name:'收藏',exact:true});
        await favorites.check();

        await jump(...parameterJump);
        const lock=config.locator('.vc-lock').first();
        if(await lock.getAttribute('aria-pressed')==='false')await lock.click();
        assert.equal(await lock.getAttribute('aria-pressed'),'true');

        await jump(...previewJump);
        const full=button(config,'完整'),short=button(config,'精简');
        await full.click();
        const fullText=await preview.inputValue();
        await short.click();
        const compactText=await preview.inputValue();
        assert(fullText.length>0&&compactText.length>0,id);
        await jump(...presetJump);
        assert.equal(await quick.inputValue(),preset);
        assert.equal(await search.inputValue(),preset);
        assert(await favorites.isChecked());
        assert.equal(await star.getAttribute('aria-pressed'),'true');
        await jump(...parameterJump);
        assert.equal(await lock.getAttribute('aria-pressed'),'true');
        await jump(...previewJump);
        assert.equal(await short.getAttribute('aria-pressed'),'true');
        assert.equal(await preview.inputValue(),compactText);
        await full.click();
        assert.equal(await preview.inputValue(),fullText);
        evidence.libraries.push({id,preset,search:true,favorite:true,lock:true,promptModes:true});
      }
      await library.selectOption('camera_variation');
      await jump(...targetNames[1]);
      const focal=config.getByLabel('镜头焦距',{exact:true});
      const focalLock=button(config,'锁定镜头焦距');
      if(await focalLock.getAttribute('aria-pressed')==='true')await focalLock.click();
      const focalValue=await focal.inputValue()==='F03'?'F04':'F03';
      await focal.selectOption(focalValue);
      await jump(...targetNames[2]);
      const manualPrompt=await preview.inputValue();
      await jump(...targetNames[0]);
      await jump(...targetNames[1]);
      assert.equal(await focal.inputValue(),focalValue);
      await jump(...targetNames[2]);
      assert.equal(await preview.inputValue(),manualPrompt);
      evidence.paths.push('manually edited camera focal length and its preview survive repeated navigation');

      await page.keyboard.press('Escape');
      await config.waitFor({state:'hidden'});
      assert(await focused(launch));
      evidence.paths.push('narrow configurator closes by keyboard to its opener');

    }
    assert.deepEqual(evidence.pageErrors,[]);
    assert.deepEqual(evidence.externalRequests,[]);
    evidence.status='passed';
  } finally {
    await context?.close();
    assert.equal(path.dirname(path.resolve(temp)),path.resolve(os.tmpdir()));
    assert(path.basename(temp).startsWith('yingzuo-fe02-browser-'));
    await fs.rm(temp,{recursive:true,force:true,maxRetries:4,retryDelay:150});
    await fs.writeFile(path.join(output,phase+'-browser.json'),JSON.stringify(evidence,null,2)+'\n');
  }
  console.log(JSON.stringify(evidence,null,2));
}

run().catch(error=>{console.error(error);process.exitCode=1;});
