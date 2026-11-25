/* Run npm run build first. PLAYWRIGHT_CORE and CHROMIUM_PATH select local test tools. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { zipSync, strToU8 } = require('fflate');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const root = path.resolve(__dirname, '..');
const output = path.resolve(process.argv[2] || path.join(root, 'collaboration/evidence/S02-48'));
const library = require('../src/shared/parameter-libraries/photographic-color.json');
const digest = value => createHash('sha256').update(value).digest('hex');
const evidence = { platform: process.platform, cases: [], checks: [], pageErrors: [] };

async function verify() {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'yingzuo-s02-'));
  const ext = path.join(temp, 'extension');
  let ctx;
  try {
    await fs.mkdir(output, {recursive:true});
    await fs.cp(path.join(root, 'dist/extension'), ext, {recursive:true});
    const manifestPath = path.join(ext, 'manifest.json');
    const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    manifest.permissions = manifest.permissions.filter(p => p !== 'nativeMessaging');
    manifest.host_permissions = [];
    manifest.content_scripts = [];
    manifest.content_security_policy.extension_pages += "; connect-src 'self'";
    await fs.writeFile(manifestPath, JSON.stringify(manifest));
    const extId = (await fs.readFile(path.join(root, 'extension-id.txt'), 'utf8')).trim();
    const url = 'chrome-extension://' + extId + '/index.html';
    evidence.uiBundleSha256 = digest(await fs.readFile(path.join(ext, 'ui.js')));
    evidence.backgroundBundleSha256 = digest(await fs.readFile(path.join(ext, 'background.js')));
    evidence.nativeMessaging = manifest.permissions.includes('nativeMessaging');
    async function launch() {
      ctx = await chromium.launchPersistentContext(path.join(temp, 'profile'), {
        headless:true, executablePath:process.env.CHROMIUM_PATH, viewport:{width:1440,height:960},
        args:['--disable-background-networking', '--disable-sync', '--no-first-run',
          '--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=<-loopback>',
          '--disable-extensions-except=' + ext, '--load-extension=' + ext]
      });
      ctx.setDefaultTimeout(12000);
      await ctx.route(/^https?:\/\//, route => route.abort());
      evidence.browser = ctx.browser().version();
      const page = await ctx.newPage();
      page.on('pageerror', err => evidence.pageErrors.push(err.message));
      page.on('dialog', async d => {
        if (d.type()==='confirm' && d.message().endsWith('仍使用这组参数？')) {
          (evidence.confirmedWarnings ??= []).push(d.message());
          await d.accept();
        } else await d.dismiss();
      });

      await page.goto(url);
      return page;
    }
    let page = await launch();
    const config = () => page.locator('dialog.modal[open]');
    const button = (container,name) => container.getByRole('button',{name,exact:true});
    const pick = () => config().getByLabel('快捷组合预设',{exact:true});
    const tone = () => config().getByLabel('总体色调',{exact:true});
    const preview = () => config().getByLabel('参数提示词预览');
    const shot = name => page.screenshot({path:path.join(output,name+'.png'),animations:'disabled'});
    const read = (op) => page.evaluate(async op => {
      const response = await chrome.runtime.sendMessage({portraitStudio:1,op});
      if (!response.ok) throw Error('读取验收状态失败 ' + op);
      return response.data;
    },op);
    async function open() {
      await button(page,'摄影色彩').click();
      await pick().waitFor();
    }
    async function applyAndClose(){
      await button(config(),'应用到本次生图').click();
      await page.waitForFunction(()=>!document.querySelector('dialog.modal[open]') || document.querySelector('dialog.modal[open] [role="alert"]'));
      if(await config().isVisible()) throw Error(await config().getByRole('alert').first().innerText());
    }
    const draft = async () => (await read('state')).draft;
    const applied = d => (d.inputs?.parameters || []).filter(block=>block.id==='photographic_color');
    const hand = '窗边静物，保留手写正文和标点。';
    await page.getByLabel('创作提示词',{exact:true}).fill(hand);
    await page.getByLabel('创作提示词',{exact:true}).blur();
    await page.waitForFunction(async text => (await chrome.runtime.sendMessage({portraitStudio:1,op:'state'})).data.draft.prompt===text,hand);
    const start = await draft();
    const startPaletteCount = (await read('studio.colors.list')).length;
    await open();
    assert.equal(await config().locator('.vc-variable-group > h4').count(),30);
    assert.equal(await config().locator('.vc-variable[data-variable]').count(),37);
    const groups = config().getByLabel('预设分类');
    for (const category of ['真实摄影','艺术美学']) {
      await groups.selectOption({label:category});
      assert.equal(await config().locator('.pc-preset-pick').count(),24,category);
    }
    await groups.selectOption('');
    const search=config().getByLabel('搜索预设');
    await search.fill(library.presets[0].id);
    assert.equal(await config().locator('.pc-preset-pick').count(),1);
    await search.fill('');
    evidence.checks.push('30 groups, 37 variables, 24+24 categories, ID search');
    const toneId = 'PC_A01_TONE';
    const toneOptions = library.variables.find(v=>v.id===toneId).options;
    const saved=[];
    const seenFull=new Set(), seenShort=new Set();
    for (const [i,preset] of library.presets.entries()) {
      const row = { id:preset.id, name:preset.name, category:preset.category };
      evidence.cases.push(row);
      const next = library.presets[(i+1)%library.presets.length];
      await pick().selectOption(preset.id);
      await button(config(),'完整').click();
      const full = await preview().inputValue();
      assert.match(full,/整体[：:]/);
      for (const layer of ['明度与彩度','空间与对象','保护']) assert(full.includes(layer+'：'),preset.id+' '+layer);
      const swatches = await config().locator('.vc-swatches span').evaluateAll(spans=>spans.map(s=>s.title.split(' ').pop().toUpperCase()));
      assert.deepEqual(swatches,preset.candidate_palette.map(c=>c.hex.toUpperCase()));
      assert(!/#[\dA-F]{6}/i.test(full),preset.id+' auto-adopted palette');
      await button(config(),'精简').click();
      const short = await preview().inputValue();
      assert(short.length>0 && short.length<full.length,preset.id+' compact');
      row.fullSha256=digest(full);row.compactSha256=digest(short);
      row.fullChars=full.length;row.compactChars=short.length;
      row.designIntent=preset.agent_metadata.meaning;row.candidateHex=swatches;row.fullPrompt=full;row.compactPrompt=short;
      seenFull.add(full);seenShort.add(short);
      if (i===0 || (preset.category==='art_color' && !evidence.artScreenshot)) {
        await button(config(),'完整').click();
        await shot(i===0?'01-真实摄影预设':'02-艺术美学预设');
        if (preset.category==='art_color') evidence.artScreenshot=true;
        await button(config(),'精简').click();
      }
      const original = await tone().inputValue();
      const change = toneOptions.find(o=>o.id!==original && !next.selections[toneId]?.includes(o.id));
      await tone().selectOption(change.id);
      const editedShort = await preview().inputValue();
      assert.notEqual(editedShort,short,preset.id+' change compact');
      await button(config(),'完整').click();
      const editedFull = await preview().inputValue();
      assert.notEqual(editedFull,full,preset.id+' change full');
      await button(config(),'锁定总体色调').click();
      await pick().selectOption(next.id);
      assert(await tone().isDisabled());
      assert.equal(await tone().inputValue(),change.id);
      await pick().selectOption(preset.id);
      assert.equal(await tone().inputValue(),change.id);
      await button(config(),'锁定总体色调').click();
      assert.equal(await preview().inputValue(),editedFull);
      await button(config(),'保存组合').click();
      const name='S02 验收 '+preset.id;
      await config().getByLabel('组合名称').fill(name);
      await button(config(),'保存到收藏').click();
      await config().getByLabel('组合名称').waitFor({state:'hidden'});
      const customId=await pick().inputValue();
      assert(customId.startsWith('P-'));
      row.editedTone=change.id;row.lockedAcross=next.id;row.saved=true;
      saved.push({row,customId,editedFull,editedShort});
      if ((i+1)%8===0) console.log('已检查 '+(i+1)+' / 48');
    }
    assert.equal(seenFull.size,48);assert.equal(seenShort.size,48);
    assert.equal((await read('studio.colors.list')).length,startPaletteCount);
    assert.deepEqual(await draft(),start);
    await ctx.close();
    page=await launch();
    await open();
    for (const {row,customId,editedFull,editedShort} of saved) {
      await pick().selectOption(customId);
      await button(config(),'完整').click();
      assert.equal(await tone().inputValue(),row.editedTone);
      assert.equal(await preview().inputValue(),editedFull);
      await button(config(),'精简').click();
      assert.equal(await preview().inputValue(),editedShort);
      row.restoredAfterRestart=true;
    }
    evidence.checks.push('All custom variants reopened after browser restart; no pre-adoption asset or draft mutations');
    await button(config(),'关闭').click();
    await button(page,'色彩工作室').click();
    const studio=page.locator('dialog.cs-dialog[open]');
    await button(studio,'保存方案').click();
    const plan=studio.getByRole('region',{name:'摄影方案'});
    const boxes=plan.getByRole('checkbox');
    await boxes.first().waitFor();
    assert.equal(await boxes.count(),6);
    const colorBox=plan.getByRole('checkbox',{name:/专业摄影色彩/});

    const snapshot = async () => (await read('parameters.list')).map(r=>({id:r.id,version:r.version,choice:r.config.choice,preset:r.config.preset,libraryVersion:r.config.library?.version}));
    for (const count of [5,6]) {
      const name='S02 隔离验收 '+count+' 模块';
      for(const box of await boxes.all()) await box.check();
      if(count===5) await colorBox.uncheck();
      await plan.getByLabel('新方案名称').fill(name);
      await button(plan,'将所选当前配置保存到方案库').click();
      await plan.getByLabel('方案库',{exact:true}).selectOption({label:name+' · v1'});
      for(const box of await boxes.all()) await box.check();
      if(count===5) await colorBox.uncheck();
      await button(plan,'预览参数变更').click();
      assert.equal(await plan.locator('.cs-review details').count(),count);
      const before=await snapshot();
      await button(plan,'确认写回所选配置').click();
      await plan.locator('.cs-review').waitFor({state:'hidden'});
      const after=await snapshot();
      assert.equal(after.filter(r=>r.version===before.find(b=>b.id===r.id).version+1).length,count);

    }
    await button(plan,'关闭面板').click();
    await page.keyboard.press('Escape');
    await studio.waitFor({state:'hidden'});
    evidence.checks.push('Saved and reapplied five original modules and six including photographic color through Color Studio');
    const beforeInvalid=await snapshot();
    const requests=[
      {label:'stale record',rows:[beforeInvalid[0],{...beforeInvalid[1],version:beforeInvalid[1].version-1}]},
      {label:'unknown module',rows:[beforeInvalid[0],{...beforeInvalid[1],id:'unregistered-test-module'}]},
      {label:'duplicate module',rows:[beforeInvalid[0],beforeInvalid[0]]},
      {label:'byte budget',rows:[beforeInvalid[0],{...beforeInvalid[1],choice:{...beforeInvalid[1].choice,supplement:'甲'.repeat(360000)}}]}
    ];
    for (const invalid of requests) {
      const result=await page.evaluate(changes=>chrome.runtime.sendMessage({portraitStudio:1,op:'parameters.applyChoices',changes}),invalid.rows);
      assert.equal(result.ok,false,invalid.label);
      assert.deepEqual(await snapshot(),beforeInvalid,invalid.label+' must not write any module');
      evidence.checks.push(invalid.label+' rejected atomically');
    }
    await open();
    const first=library.presets[0];
    await pick().selectOption(first.id);
    await button(config(),'完整').click();
    const preAdoption=await preview().inputValue();
    await button(config(),'采用候选色板…').click();
    await button(config(),'取消').click();
    assert.equal(await preview().inputValue(),preAdoption);
    assert.equal((await read('studio.colors.list')).length,startPaletteCount);
    await button(config(),'采用候选色板…').click();
    const weights=config().getByRole('region',{name:'候选色板'}).getByRole('spinbutton');
    await weights.first().fill('3');
    await shot('03-候选色板确认');
    await button(config(),'确认采用到色库').click();
    await button(config(),'取消采用').waitFor();
    const adoptedText=await preview().inputValue();
    assert(adoptedText.includes(first.candidate_palette[0].hex));
    assert.equal((await read('studio.colors.list')).length,startPaletteCount+1);
    await applyAndClose();
    const afterAdoption=await draft(), firstBlocks=applied(afterAdoption);
    assert.equal(firstBlocks.length,1);assert.equal(afterAdoption.prompt,hand);
    assert.equal(firstBlocks[0].text,adoptedText);
    const adoption=firstBlocks[0].adoptedPalette;
    assert(adoption.assetId && adoption.revision>=1);
    assert(adoption.palette.colors[0].weight>adoption.palette.colors[1].weight);
    assert.equal(afterAdoption.sourceId,start.sourceId);
    assert.deepEqual(afterAdoption.inputs.extraSourceIds,start.inputs?.extraSourceIds);
    await open();
    await pick().selectOption(library.presets[1].id);
    await applyAndClose();
    const replaced=await draft();
    assert.equal(replaced.prompt,hand);
    assert.equal(applied(replaced).length,1);
    assert.notEqual(applied(replaced)[0].text,adoptedText);
    await open();
    await applyAndClose(); // An idempotent second click must preserve the previous undo point.
    await button(page,'撤销摄影色彩应用').click();
    await button(page,'撤销摄影色彩应用').waitFor({state:'hidden'});
    assert.deepEqual(applied(await draft()),firstBlocks);
    assert.equal((await draft()).prompt,hand);
    await shot('04-工作台撤销替换');
    await open();
    await pick().selectOption(library.presets[1].id);
    await applyAndClose();
    const peer=await ctx.newPage();
    await peer.goto(url);
    await button(peer,'移除'+applied(await draft())[0].name).click();
    await peer.waitForFunction(async()=>(await chrome.runtime.sendMessage({portraitStudio:1,op:'state'})).data.draft.inputs.parameters?.some(b=>b.id==='photographic_color')!==true);
    await button(page,'撤销摄影色彩应用').waitFor({state:'hidden'});
    assert.equal(applied(await draft()).length,0);
    assert.equal((await draft()).prompt,hand);
    await require('./test-photographic-undo-races.cjs')({page,peer,library,hand,checks:evidence.checks});
    await peer.close();
    const emptyDraft=await draft();
    const restore=await page.evaluate(([base,blocks])=>chrome.runtime.sendMessage({portraitStudio:1,op:'draft.save',...base,inputs:{...base.inputs,parameters:[...base.inputs.parameters??[],...blocks]},expectedDraft:base}),[emptyDraft,firstBlocks]);
    assert.equal(restore.data.saved,true);
    await button(page,'移除'+firstBlocks[0].name).waitFor();
    evidence.checks.push('Removing photographic color in a second window retires the stale undo button and retains the handwritten prompt');
    await open();
    await pick().selectOption(library.presets[2].id);
    const otherPage=await ctx.newPage();
    await otherPage.goto(url);
    const revised=hand+' 第二个测试窗口修改。';
    const editor=otherPage.getByLabel('创作提示词',{exact:true});
    await editor.fill(revised);
    await editor.blur();
    await otherPage.waitForFunction(async text=>(await chrome.runtime.sendMessage({portraitStudio:1,op:'state'})).data.draft.prompt===text,revised);
    await button(config(),'应用到本次生图').click();
    await config().getByRole('alert').filter({hasText:'人物或草稿已更新，请重新预览'}).waitFor();
    assert.equal((await draft()).prompt,revised);
    assert.deepEqual(applied(await draft()),firstBlocks);
    await otherPage.close();
    evidence.checks.push('A second real workbench window edited the draft; stale color apply rejected, latest text and previous block retained');
    await button(config(),'关闭').click();
    const rpc=(op,message)=>page.evaluate(([op,m])=>chrome.runtime.sendMessage({portraitStudio:1,op,...m}),[op,message]);
    const syntheticAsset=(await read('studio.colors.list')).find(a=>a.id===adoption.assetId);
    const revisedAsset=await rpc('studio.colors.save',{asset:{...syntheticAsset,name:'合成资产 v2'}});
    assert(revisedAsset.ok);
    const frozenRequest={kind:'generate',mode:'prompt',prompt:hand,inputs:{recipe:true,source:false,identity:false,decompose:false,white:false,parameters:firstBlocks}};
    async function rejectStaleDraft(){
      const response=await rpc('job.create',{request:frozenRequest});
      assert.equal(response.ok,false);
      assert.match(response.error,/没有匹配的采用版本/);
    }
    await rejectStaleDraft();
    assert((await rpc('studio.colors.delete',{id:adoption.assetId,revision:revisedAsset.data.revision})).ok);
    await rejectStaleDraft();
    evidence.checks.push('Actual workbench block rejected by the background after revision change and deletion; zero submitted jobs');
    const beforeImport=await read('state');
    const template={...beforeImport.templates.find(t=>t.kind==='generation'),id:'external-color-recipe',isDefault:false,
      name:'S02 历史配色',instruction:adoptedText,photography:{schema:1,modules:[{id:library.library_id,libraryVersion:library.version,
        preset:first.id,choice:{selections:first.selections,custom_values:{},adoptedPalette:adoption},text:adoptedText}]}};
    await button(page,'方案库').click();
    await config().locator('input[type=file]').setInputFiles({name:'历史方案.json',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify({format:'portrait-studio-template',schema:1,template}))});
    const history=config().getByRole('region',{name:'历史方案只读预览'});
    await history.waitFor();
    const frozenText=history.getByLabel('冻结方案正文');
    assert.equal(await frozenText.inputValue(),adoptedText);
    assert(await frozenText.evaluate(t=>t.readOnly));
    assert.equal(await history.getByLabel(/冻结模块文字/).inputValue(),adoptedText);
    assert.equal(await button(config(),'保存配方').count(),0);
    assert.equal((await read('state')).templates.length,beforeImport.templates.length);
    assert.equal((await read('studio.colors.list')).length,startPaletteCount);
    await page.locator('.toast').first().waitFor({state:'hidden'});
    await shot('05-外部方案只读恢复');
    await button(history,'确认按历史快照新建并采用色板').click();
    const save=button(config(),'保存配方');
    await save.waitFor();
    assert.equal(await config().getByLabel('生图配方正文',{exact:true}).inputValue(),adoptedText);
    await save.click();
    await save.waitFor({state:'hidden'});
    const savedHistory=(await read('state')).templates.find(t=>t.name===template.name);
    assert(savedHistory && savedHistory.id!==template.id);
    const readopted=savedHistory.photography.modules[0].choice.adoptedPalette;
    assert.notEqual(readopted.assetId,adoption.assetId);
    assert.deepEqual(readopted.palette.colors,adoption.palette.colors);
    evidence.checks.push('Single external JSON showed readonly frozen text, no implicit writes; explicit re-adoption created a new local ID and saved a copy');
    await button(config(),'关闭').click();
    const retired={...template,id:'s02-retired-module',name:'S02 历史参数版本失配',version:1,instruction:'冻结的旧摄影正文',
      photography:{schema:1,modules:[{id:library.library_id,libraryVersion:'retired',preset:'',text:'冻结旧模块',
        choice:{selections:{},custom_values:{}}}]}};
    const edited={...template,id:'s02-ambiguous-color',name:'S02 旧色彩段手工插入',version:1,
      instruction:adoptedText.replace('\n','\n手写插入：只保留这个场景描述。\n')};
    const archiveManifest={format:'portrait-studio',schema:1,createdAt:1,assets:[],images:[],cards:[],
      templates:[retired,edited],jobs:[],creations:[],prefs:beforeImport.prefs};
    const backup=zipSync({'manifest.json':strToU8(JSON.stringify(archiveManifest))});
    const upload=await rpc('backup.uploadBegin',{size:backup.length});
    assert(upload.ok);
    const {token}=upload.data;
    assert((await rpc('backup.uploadChunk',{token,offset:0,data:Buffer.from(backup).toString('base64')})).ok);
    assert((await rpc('backup.inspect',{token})).ok);
    assert((await rpc('backup.import',{token,policy:'keep'})).ok);

    const recipeInput=page.getByLabel('本次生图配方',{exact:true});
    await recipeInput.selectOption(retired.id);
    await page.locator('.toast').filter({hasText:/版本已变化/}).first().waitFor();
    assert.notEqual(await recipeInput.inputValue(),retired.id);
    const defaultResult=await rpc('template.default',{id:retired.id});
    assert.equal(defaultResult.ok,false);
    assert.match(defaultResult.error,/版本/);
    await button(page,'方案库').click();
    await button(config(),'生图配方').click();
    const archived=config().locator('article').filter({hasText:retired.name});
    await button(archived,'查看').click();
    await history.waitFor();
    assert.equal(await frozenText.inputValue(),retired.instruction);
    assert(await frozenText.evaluate(t=>t.readOnly));
    assert.equal(await button(config(),'保存配方').count(),0);
    await page.locator('.toast').first().waitFor({state:'hidden'});
    await shot('06-ZIP旧模块只读');
    await button(history,'返回方案库').click();
    await button(config(),'关闭').click();

    for(const [templateId,error,parameters] of [
      [retired.id,/版本/,undefined],
      [edited.id,/色彩.*冲突/,[{id:library.library_id,name:'独立色彩',text:'冷蓝与银灰'}]],
    ]){
      const request={...frozenRequest,sourceId:'synthetic-source',count:3,inputs:{...frozenRequest.inputs,
        generationRecipeId:templateId,includePanelPrompt:true,parameters}};
      for(const [op,args] of [['job.create',{request}],['job.prepare',{request,outputs:['reverse'],generateAfter:true}]]){
        const result=await rpc(op,args);
        assert.equal(result.ok,false);
        assert.match(result.error,error);
      }
      assert.equal((await read('state')).jobs.length,0);
    }
    evidence.checks.push('ZIP-restored stale modules are readonly and rejected by workbench selection, set-default, ordinary enqueue and one-click preparation');
    evidence.checks.push('An ambiguous edited color recipe rejects ordinary enqueue and the entire preparation group, with zero queued jobs');
    const state=await read('state');
    assert.equal(state.jobs.length,0);
    assert.equal(state.cards.length,0);
    assert.deepEqual(evidence.pageErrors,[]);
    evidence.checks.push('Explicit adoption and cancellation; palette asset revision and weight snapshot; apply/replace/undo; handwritten draft preserved; zero generation jobs');
    evidence.status='passed';
  } catch (error) {
    evidence.status='failed';
    evidence.failure=String(error.message).replaceAll(temp,'<temp>');
    throw error;
  } finally {
    await ctx?.close();
    await fs.writeFile(path.join(output,'浏览器实测矩阵.json'),JSON.stringify(evidence,null,2)+'\n');
    const relative=path.relative(os.tmpdir(),temp);
    if(relative.startsWith('yingzuo-s02-') && path.basename(relative)===relative) await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:250});
  }
}
verify().catch(error=>{console.error(error);process.exitCode=1;});
