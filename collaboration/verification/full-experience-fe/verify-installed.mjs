import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdir,mkdtemp,readFile,realpath,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {verifySurfaces} from './verify-surfaces.mjs';
import {verifyDirectorAdoption} from './verify-director-adoption.mjs';
import {verifyAuditEdit} from './verify-audit-edit.mjs';
import {verifyFormalSelection} from './verify-formal-selection.mjs';

const [folder,outFolder,sha]=process.argv.slice(2);
const strictReferenceLayout=process.argv.includes('--require-readable-references');
assert.ok(folder&&outFolder&&/^[a-f0-9]{40}$/.test(sha??''),'传入隔离制品、证据目录和完整源码 SHA');
const extension=await realpath(folder);
const out=resolve(outFolder);
const isolatedRoot=/^[A-Z]:\\YingzuoStudio\\verification\\full-experience-fe\\/i;
assert.match(extension,isolatedRoot);
assert.match(out,isolatedRoot);
await mkdir(out,{recursive:true});
const profile=await mkdtemp(join(out,'browser-'));
const manifestSource=await readFile(join(extension,'manifest.json'));
const manifest=JSON.parse(manifestSource.toString());
assert.ok(!manifest.permissions.includes('nativeMessaging'),'仅允许无 Native 的隔离副本');
const worker=await readFile(join(extension,manifest.background.service_worker));
assert.ok(worker.toString().includes('offline-synthetic'),'仅验证已注入合成通道的副本');
const digest=value=>createHash('sha256').update(value).digest('hex');
const extensionId=digest(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,letter=>'abcdefghijklmnop'[Number.parseInt(letter,16)]);
const ui=await readFile(join(extension,'ui.js'));
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const context=await chromium.launchPersistentContext(profile,{
  executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,offline:true,viewport:{width:1440,height:900},
  args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND',
    '--disable-extensions-except='+extension,'--load-extension='+extension],
});
const external=[],errors=[];
function measureReferenceLabels(slots){
  const luminance=color=>color.match(/[\d.]+/g).slice(0,3).map(value=>Number(value)/255)
    .map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4)
    .reduce((sum,value,index)=>sum+value*[.2126,.7152,.0722][index],0);
  return slots.flatMap(slot=>{
    const label=slot.querySelector('label');
    if(!label)return [];
    const range=document.createRange();range.selectNodeContents(label);
    const outer=slot.getBoundingClientRect(),inner=range.getBoundingClientRect();
    let backdrop=label;
    while(backdrop.parentElement&&getComputedStyle(backdrop).backgroundColor==='rgba(0, 0, 0, 0)')backdrop=backdrop.parentElement;
    const background=getComputedStyle(backdrop).backgroundColor,foreground=getComputedStyle(label).color;
    const colors=[luminance(background),luminance(foreground)].sort((a,b)=>b-a);
    return [{label:label.textContent,slotWidth:Math.round(outer.width),labelWidth:Math.round(inner.width),
      overflows:inner.left<outer.left-1||inner.right>outer.right+1,
      contrast:Number(((colors[0]+.05)/(colors[1]+.05)).toFixed(2))}];
  });
}
try{
  await context.route(/^https?:/i,route=>{external.push(new URL(route.request().url()).origin);return route.abort();});
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('chrome-extension://'+extensionId+'/index.html?standalone=1');
  const shell=page.locator('.yz-experience');
  await shell.waitFor();
  const main=page.getByRole('navigation',{name:'主导航',exact:true});
  assert.deepEqual(await main.getByRole('button').allTextContents(),['工作台','专业库','人物卡','我的资产']);
  const send=async (op,fields={})=>{
    const answer=await page.evaluate(message=>chrome.runtime.sendMessage({portraitStudio:1,...message}),{op,...fields});
    assert.equal(answer?.ok,true,answer?.error);
    return answer.data;
  };
  const image=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=28;canvas.height=32;
    const draw=canvas.getContext('2d');
    draw.fillStyle='#625481';draw.fillRect(0,0,28,32);
    draw.fillStyle='#deaf91';draw.fillRect(7,5,14,22);
    return canvas.toDataURL('image/png');
  });
  const {id}=await send('asset.add',{dataUrl:image,name:'P02 合成样片'});
  const initial=await send('state');
  assert.equal(initial.draft.sourceId,id);
  assert.equal(initial.jobs.length,0);

  const edit=page.getByRole('button',{name:'最大化创作编辑',exact:true});
  await edit.click();
  const spaces=page.getByRole('navigation',{name:'专业空间',exact:true});
  await spaces.getByRole('button',{name:'参考素材',exact:true}).click();
  await page.waitForFunction(()=>document.activeElement?.dataset.yzHeading==='references');
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='最大化创作编辑');

  const dock=page.getByRole('region',{name:'全局生成控制栏'});
  const reverseButton=dock.getByRole('button',{name:'反推加工',exact:true});
  await reverseButton.click();
  const reverse=page.getByRole('dialog',{name:'分类反推',exact:true});
  await reverse.getByRole('checkbox',{name:'整体提示词反推',exact:true}).waitFor();
  assert.equal(await reverse.count(),1);
  await page.keyboard.press('Escape');
  await reverse.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.activeElement?.textContent==='反推加工');

  for(const label of ['专业库','人物卡','我的资产']){
    await main.getByRole('button',{name:label,exact:true}).click();
    await page.getByRole('heading',{name:label,level:1,exact:true}).waitFor();
    assert.equal(await dock.isVisible(),false);
    assert.equal(await main.getByRole('button',{name:label,exact:true}).getAttribute('aria-current'),'page');
  }
  await main.getByRole('button',{name:'工作台',exact:true}).click();
  assert.ok(await dock.isVisible());
  const pickAsset=page.getByTitle('从资产库选样片',{exact:true});
  await pickAsset.click();
  await page.getByRole('button',{name:'选作样片',exact:true}).waitFor();
  await page.getByRole('button',{name:'返回工作台',exact:true}).click();
  await page.waitForFunction(()=>document.activeElement?.getAttribute('title')==='从资产库选样片');
  const pickCharacter=page.getByRole('button',{name:'新建人物卡',exact:true}).first();
  await pickCharacter.click();
  await page.getByRole('heading',{name:'人物卡',level:1,exact:true}).waitFor();
  await page.getByRole('button',{name:'返回工作台',exact:true}).click();
  await page.waitForFunction(()=>document.activeElement?.textContent==='新建人物卡');
  const settings=main.locator('..').getByRole('button',{name:'设置',exact:true});
  await settings.click();
  await page.getByRole('dialog',{name:'工作台设置',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog',{name:'工作台设置',exact:true}).waitFor({state:'hidden'});

  const widths=[];
  for(const width of [375,570,970,1024,1440]){
    await page.setViewportSize({width,height:900});
    const expected=width>=1180?'wide':width>=760?'medium':width>=576?'compact':'narrow';
    await page.waitForFunction(expected=>document.querySelector('.yz-experience').dataset.experienceWidth===expected,expected);
    const scrollWidth=await page.evaluate(()=>document.documentElement.scrollWidth);
    assert.ok(scrollWidth<=width,JSON.stringify({width,scrollWidth}));
    widths.push({width,scrollWidth});
  }
  const theme=page.getByRole('combobox',{name:'界面主题',exact:true});
  await theme.selectOption('dark');
  await page.waitForFunction(()=>document.querySelector('.yz-experience').dataset.experienceTheme==='dark');
  await shell.evaluate(async root=>{
    await new Promise(tick=>requestAnimationFrame(tick));
    const animations=[...root.querySelectorAll('.yz-x-header button')].flatMap(node=>node.getAnimations());
    await Promise.allSettled(animations.map(animation=>animation.finished));
  });
  const darkControlStyles=await shell.evaluate(root=>{
    const samples={brand:'.yz-x-brand',navigation:'.yz-x-nav button',configuration:'.experience-references .generation-reference label'};
    return Object.fromEntries(Object.entries(samples).flatMap(([key,selector])=>{
      const node=root.querySelector(selector);
      if(!node)return [];
      const style=getComputedStyle(node);
      let backdrop=node;
      while(backdrop.parentElement&&getComputedStyle(backdrop).backgroundColor==='rgba(0, 0, 0, 0)')backdrop=backdrop.parentElement;
      return [[key,{color:style.color,background:getComputedStyle(backdrop).backgroundColor}]];
    }));
  });
  await page.screenshot({path:join(out,'独立扩展-深色五栏.png')});
  await theme.selectOption('light');
  await page.waitForFunction(()=>document.querySelector('.yz-experience').dataset.experienceTheme==='light');
  await shell.evaluate(async root=>{
    await new Promise(tick=>requestAnimationFrame(tick));
    const animations=[...root.querySelectorAll('.yz-x-header button')].flatMap(node=>node.getAnimations());
    await Promise.allSettled(animations.map(animation=>animation.finished));
  });
  await page.screenshot({path:join(out,'独立扩展-浅色五栏.png')});
  const referenceWidths=[];
  for(const themeChoice of ['dark','light']){
    await theme.selectOption(themeChoice);
    await page.waitForFunction(choice=>document.querySelector('.yz-experience').dataset.experienceTheme===choice,themeChoice);
    for(const {width} of widths){
      await page.setViewportSize({width,height:900});
      await page.evaluate(()=>new Promise(tick=>requestAnimationFrame(()=>requestAnimationFrame(tick))));
      const slots=await page.locator('.experience-references .generation-reference:not(.slot-identity)').evaluateAll(measureReferenceLabels);
      assert.equal(slots.length,4);
      if(strictReferenceLayout)for(const slot of slots){
        assert.equal(slot.overflows,false,JSON.stringify({themeChoice,width,...slot}));
        assert.ok(slot.contrast>=4.5,JSON.stringify({themeChoice,width,...slot}));
      }
      referenceWidths.push({theme:themeChoice,width,slots});
    }
  }
  const referenceLabelOverflow=referenceWidths.find(item=>item.theme==='light'&&item.width===1440).slots.filter(slot=>slot.overflows);
  const finalState=await send('state');
  assert.deepEqual(finalState.draft,initial.draft);
  assert.deepEqual(finalState.jobs,initial.jobs);
  assert.deepEqual(finalState.creations,initial.creations);
  const replacement=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=16;canvas.height=20;
    const draw=canvas.getContext('2d');
    draw.fillStyle='#496f82';
    draw.fillRect(0,0,16,20);
    return canvas.toDataURL('image/png');
  });
  const saved=await send('asset.add',{dataUrl:replacement,name:'P02 明确选择样片',setDraft:false});
  assert.equal((await send('state')).draft.sourceId,id);
  await pickAsset.click();
  const item=page.locator('[data-asset-id="'+saved.id+'"]');
  await item.getByRole('button',{name:'选作样片',exact:true}).click();
  try{
    await page.waitForFunction(()=>document.activeElement?.getAttribute('title')==='从资产库选样片',null,{timeout:4500});
  }catch(error){
    const focus=await page.evaluate(()=>({
      focus:document.activeElement?.outerHTML.slice(0,300),
      tab:document.querySelector('.yz-x-nav [aria-current="page"]')?.textContent,
      visibleToasts:[...document.querySelectorAll('.toast')].map(toast=>toast.textContent),
    }));
    const draft=(await send('state')).draft;
    await page.screenshot({path:join(out,'样片选择-回焦失败.png')});
    await writeFile(join(out,'asset-pick-focus-error.json'),JSON.stringify({focus,draft,saved:saved.id},null,2)+'\n');
    throw error;
  }
  const afterPick=await send('state');
  assert.equal(afterPick.draft.sourceId,saved.id);
  assert.deepEqual(afterPick.jobs,initial.jobs);
  assert.deepEqual(afterPick.creations,initial.creations);
  const surfaces=process.argv.includes('--surfaces')?await verifySurfaces({
    page,send,sourceId:saved.id,out,full:process.argv.includes('--resumed'),
    localRequest:process.argv.includes('--local-request'),extended:process.argv.includes('--series-and-freeze'),
  }):undefined;
  const directorAdoption=process.argv.includes('--director-adoption')?await verifyDirectorAdoption({
    page,send,sourceId:saved.id,out,undo:process.argv.includes('--director-undo'),
  }):undefined;
  const promptAndRecipe=process.argv.includes('--protected-prompt')?await verifyAuditEdit({
    page,send,sourceId:saved.id,out,recipe:process.argv.includes('--exact-recipe'),
  }):undefined;
  const formalSelection=process.argv.includes('--formal-selection')?await verifyFormalSelection({
    page,send,out,resume:process.argv.includes('--restore-formal-receipt'),
  }):undefined;
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  const report={sha,version:manifest.version,chromium:context.browser().version(),widths,
    navigationSampleCount:finalState.assets.length,workbenchNavigation:true,sharedCategoryReverseOpenOnly:true,draftPreserved:true,jobsUnchanged:true,
    assetAndCharacterCancelFocus:true,explicitExistingAssetPickChangedDraft:true,
    referenceLabelOverflow,darkControlStyles,referenceWidths,surfaces,directorAdoption,promptAndRecipe,formalSelection,
    checksums:{manifest:digest(manifestSource),worker:digest(worker),ui:digest(ui)},externalRequests:external.length,pageErrors:errors};
  await writeFile(join(out,'installed-shell.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
}finally{await context.close();}
