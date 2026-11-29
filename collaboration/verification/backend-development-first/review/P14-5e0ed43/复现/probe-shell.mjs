export async function verify({assert,page,report,records}){
 page.setDefaultTimeout(7000);
 const shell=page.locator('.yz-experience');
 const theme=page.getByLabel('界面主题');
 const sc=page.getByLabel('定位生成按钮的快捷键');
 const editor=page.getByRole('textbox',{name:'创作提示词',exact:true}).first();
 const jobs=()=>records([{table:'jobs'}]);
 const clean=await jobs();
 const samples=[];
 for(const width of [360,576,800,1160,1500]){
  await page.setViewportSize({width,height:940});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const observed=await shell.evaluate(root=>({mode:root.dataset.experienceWidth,scroll:document.documentElement.scrollWidth,viewport:innerWidth}));
  const nav=page.getByRole('navigation',{name:'工作台栏目',exact:true});
  const sectionNav=await nav.isVisible();
  if(sectionNav){
   const direct=nav.getByRole('button',{name:/创作编辑/});
   await direct.click();
   assert.equal(await editor.isVisible(),true);
  }
  samples.push({width,...observed,sectionNav});
 }
 const colors=[];
 for(const value of ['light','dark']){
  await theme.selectOption(value);
  await page.waitForFunction(value=>document.querySelector('.yz-experience').dataset.experienceTheme===value,value);
  colors.push(await shell.evaluate(el=>({theme:el.dataset.experienceTheme,
    background:getComputedStyle(el).backgroundColor,color:getComputedStyle(el).color})));
 }
 assert.notDeepEqual(colors[0],colors[1]);
 await theme.focus();
 await page.keyboard.press('Tab');
 assert.notEqual(await theme.evaluate(el=>el===document.activeElement),true);
 await sc.selectOption('KeyJ');
 await editor.focus();
 await page.keyboard.press('Alt+Shift+J');
 assert.equal(await editor.evaluate(el=>el===document.activeElement),true);
 await sc.selectOption('off');
 assert.equal(await sc.inputValue(),'off');
 const marker=page.getByRole('button',{name:'恢复默认布局',exact:true});
 await marker.focus();
 await page.keyboard.press('Alt+Shift+J');
 assert.equal(await marker.evaluate(el=>el===document.activeElement),true);
 await page.getByRole('button',{name:'设置',exact:true}).first().click();
 await page.getByRole('dialog',{name:'工作台设置'}).waitFor();
 await page.keyboard.press('Escape');
 await page.getByRole('dialog',{name:'工作台设置'}).waitFor({state:'detached'});
 assert.deepEqual(await jobs(),clean);
 report.cases.shell={colors,widths:samples,keyboardTabMoves:true,noDispatchFromTextOrDisabledShortcut:true,
   settingsEscCloses:true,noNewJobs:true};
}
