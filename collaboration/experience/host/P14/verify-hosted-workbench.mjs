import assert from 'node:assert/strict';

export async function verifyHostedWorkbench(page,send,sourceId){
  const nav=page.getByRole('navigation',{name:'主导航'});
  const button=name=>page.getByRole('button',{name,exact:true});
  const active=async locator=>page.waitForFunction(el=>document.activeElement===el,await locator.elementHandle());
  const read=()=>send('state');
  await nav.getByRole('button',{name:'工作台',exact:true}).click();
  const text=page.getByRole('textbox',{name:'创作提示词'});
  const initial=await read();
  const prompt='联合验证 · 保留这一稿';
  await text.fill(prompt);
  for(const name of ['专业库','人物卡','我的资产','工作台']){
    await nav.getByRole('button',{name,exact:true}).click();
    await page.locator('[data-yz-page-heading]:visible').waitFor();
    assert.equal(await nav.getByRole('button',{name,exact:true}).getAttribute('aria-current'),'page');
  }
  assert.equal(await text.inputValue(),prompt);
  const maximize=button('最大化创作编辑');
  await maximize.click();
  const spaces=page.getByRole('navigation',{name:'专业空间'});
  for(const name of ['导演','参考素材','专业配置','作品与任务','创作编辑']){
    await spaces.getByRole('button',{name,exact:true}).click();
    assert.equal(await page.locator('[data-yz-region]:visible').count(),1);
  }
  await spaces.getByRole('button',{name:'返回常规'}).click();
  await active(maximize);
  assert.equal(await text.inputValue(),prompt);

  // Wait for the original editor's save before measuring read-only navigation.
  await page.waitForFunction(async expected=>{
    const reply=await chrome.runtime.sendMessage({portraitStudio:1,op:'state'});
    return reply.ok&&reply.data.draft.prompt===expected;
  },prompt);
  const beforePick=await read();
  const sourceButton=page.getByTitle('从资产库选样片',{exact:true});
  await sourceButton.click();
  const assetPage=page.locator('main:visible').filter({has:page.getByRole('heading',{name:'我的资产',exact:true})});
  await assetPage.getByRole('button',{name:'返回工作台',exact:true}).click();
  await active(sourceButton);
  assert.deepEqual((await read()).draft,beforePick.draft);

  const card=await send('card.save',{card:{name:'四页联测人物',tags:[],description:'合成',sourceIds:[sourceId],mainSourceId:sourceId}});
  const cardOpener=button('新建人物卡');
  const originalTrigger=await cardOpener.elementHandle();
  await cardOpener.click();
  const characterPage=page.locator('main:visible').filter({has:page.getByRole('heading',{name:'人物卡',exact:true})});
  await characterPage.getByRole('button',{name:'用于创作',exact:true}).click();
  await page.waitForFunction(el=>document.activeElement===el,originalTrigger);
  const selected=await read();
  assert.equal(selected.prefs.quick.characterId,card.id);
  assert.equal(selected.draft.inputs.identity,true);
  assert.equal(selected.draft.prompt,prompt);
  assert.deepEqual(selected.jobs.map(job=>job.id),initial.jobs.map(job=>job.id));

  await button('反推加工').click();
  const reverse=page.getByRole('dialog',{name:'分类反推',exact:true});
  await reverse.waitFor();
  await page.keyboard.press('Escape');
  await reverse.waitFor({state:'detached'});
  assert.deepEqual((await read()).jobs.map(job=>job.id),initial.jobs.map(job=>job.id));
  const widths=[];
  for(const width of [375,570,1024,1440]){
    await page.setViewportSize({width,height:900});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const geometry=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,
      workbench:document.querySelector('.studio').scrollWidth}));
    assert.ok(geometry.document<=width+1&&geometry.workbench<=width+1,JSON.stringify(geometry));
    const slots=await page.locator('.experience-references .generation-reference:not(.slot-identity)').evaluateAll(items=>items.map(item=>({
      box:item.getBoundingClientRect().width,label:item.querySelector('label').scrollWidth,
    })));
    assert.equal(slots.length,4);
    assert.ok(slots.every(item=>item.label<=item.box+1),JSON.stringify({width,slots}));
    widths.push(width);
  }
  const contrast={};
  for(const theme of ['dark','light']){
    await page.getByRole('combobox',{name:'界面主题'}).selectOption(theme);
    await page.locator('[data-experience-theme="'+theme+'"]').waitFor();
    const cards=page.locator('.experience-references .generation-reference');
    const values=await cards.evaluateAll(items=>{
      function luminance(color){
        const rgb=color.match(/[.\d]+/g).slice(0,3).map(Number).map(channel=>{
          const s=channel/255;
          return s<=0.04045?s/12.92:((s+0.055)/1.055)**2.4;
        });
        return 0.2126*rgb[0]+0.7152*rgb[1]+0.0722*rgb[2];
      }
      return items.map(item=>{
        const foreground=luminance(getComputedStyle(item.querySelector('label')).color);
        const background=luminance(getComputedStyle(item).backgroundColor);
        return (Math.max(foreground,background)+0.05)/(Math.min(foreground,background)+0.05);
      });
    });
    assert.ok(values.length===5&&values.every(value=>value>=4.5),JSON.stringify({theme,values}));
    contrast[theme]=Math.min(...values);
  }
  return {contrast,pages:4,spaces:5,editorPreserved:true,cancelRestoredAssetTrigger:true,
    cardPickRestoredTrigger:true,selectedCard:card.id,categoryDockZeroJobs:true,widths};
}

