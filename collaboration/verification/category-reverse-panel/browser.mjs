import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {build} from 'esbuild';

const output=resolve(process.argv[2]||'dist/category-reverse-browser');
await mkdir(output,{recursive:true});
const builds=await build({entryPoints:{fixture:'collaboration/verification/category-reverse-panel/fixture.ts',workbench:'src/ui/main.tsx'},
  outdir:output,write:false,bundle:true,platform:'browser',format:'iife',jsx:'automatic',logLevel:'warning'});
const outputs=new Map(builds.outputFiles.map(file=>[file.path.slice(output.length).replaceAll('\\','/'),file.contents]));
const server=createServer((request,response)=>{
  const url=new URL(request.url,'http://127.0.0.1');
  if(url.pathname==='/'){
    response.setHeader('content-type','text/html; charset=utf-8');
    response.end('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/workbench.css"></head><body><div id="root"></div><script src="/fixture.js"></script><script src="/workbench.js"></script></body></html>');
  }else if(outputs.has(url.pathname)){
    response.setHeader('content-type',url.pathname.endsWith('.css')?'text/css':'text/javascript');
    response.end(outputs.get(url.pathname));
  }else{
    response.writeHead(404);
    response.end();
  }
});
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--disable-background-networking']});
try{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({viewport:{width:1440,height:900},permissions:['clipboard-read','clipboard-write'],serviceWorkers:'block'});
  const errors=[],remote=[];
  await context.route(/^https?:/,route=>{
    if(new URL(route.request().url()).origin===origin)return route.continue();
    remote.push(route.request().url());
    return route.abort();
  });
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/?standalone=1');
  const entry=page.getByRole('button',{name:'分类反推',exact:true});
  await entry.waitFor();
  assert.equal(await entry.count(),1);
  assert.equal(await page.getByRole('region',{name:'生成参考'}).getByRole('button',{name:'分类反推',exact:true}).count(),1);
  const originalRecipe=await page.getByRole('combobox',{name:'反推方案',exact:true}).inputValue();
  const initialDraft=await page.getByRole('textbox',{name:'创作提示词'}).inputValue();
  const beforeCalls=await page.evaluate(()=>window.categoryFixture.calls.length);
  await entry.focus();
  await page.keyboard.press('Enter');
  const panel=page.getByRole('dialog',{name:'分类反推',exact:true});
  const preflight=panel.getByRole('button',{name:'预检调用及费用'});
  await panel.waitFor();
  await preflight.click();
  assert.match(await panel.locator('.category-reverse-preview').textContent(),/请明确选择一张来源/);
  await panel.getByRole('button',{name:'使用当前样片'}).click();
  await panel.getByRole('checkbox',{name:'整体提示词反推'}).check();
  await preflight.click();
  const preview=panel.locator('.category-reverse-preview');
  const wholeRows=await preview.locator('li strong').allTextContents();
  assert.deepEqual(wholeRows,['整体提示词反推']);
  assert.doesNotMatch(await preview.textContent(),/请勾选分类/);
  await panel.getByRole('checkbox',{name:'整体提示词反推'}).uncheck();

  await panel.getByRole('checkbox',{name:'白模',exact:true}).check();
  await panel.getByRole('checkbox',{name:'服装',exact:true}).check();
  await panel.getByRole('button',{name:'高级选项',exact:true}).click();
  const clothing=panel.getByRole('combobox',{name:'服装输出方式'});
  const white=panel.getByRole('combobox',{name:'白模输出方式'});
  assert.equal(await panel.getByRole('combobox',{name:'发型输出方式'}).count(),0);
  await clothing.selectOption('image');
  await panel.getByRole('radio',{name:'图文输出',exact:true}).check();
  assert.equal(await clothing.inputValue(),'image');
  assert.equal(await white.inputValue(),'');
  await preflight.click();
  assert.match(await preview.textContent(),/白模\s*·\s*图文输出/);
  assert.match(await preview.textContent(),/服装\s*·\s*仅图片（已覆盖）/);
  await panel.getByRole('button',{name:'收起高级选项'}).click();
  assert.match(await panel.locator('.category-reverse-toggle').textContent(),/2 项已选 · 1 项覆盖/);
  await panel.getByRole('checkbox',{name:'服装',exact:true}).uncheck();
  await preflight.click();
  assert.doesNotMatch(await preview.textContent(),/服装/);
  await panel.getByRole('checkbox',{name:'服装',exact:true}).check();
  await panel.getByRole('button',{name:'高级选项',exact:true}).click();
  assert.equal(await clothing.inputValue(),'image');
  await panel.getByRole('button',{name:'恢复全局',exact:true}).click();
  assert.equal(await clothing.inputValue(),'');
  await panel.getByRole('button',{name:'收起高级选项'}).click();

  await panel.getByRole('button',{name:'提示词结果',exact:true}).click();
  assert.equal(await panel.locator('.prompt-record').textContent(),'合成资料的已存正文\n  原样保留第二行');
  assert.doesNotMatch(await panel.textContent(),/另一来源的合成正文|失败记录不可见/);
  await panel.getByRole('button',{name:'复制已有正文'}).click();
  assert.equal(await page.evaluate(async ()=>(await navigator.clipboard.readText()).replace(/\r\n/g,'\n')),'合成资料的已存正文\n  原样保留第二行');
  await panel.getByRole('button',{name:'分类素材',exact:true}).click();
  await panel.getByText('提示词查看',{exact:true}).click();
  assert.deepEqual(await panel.locator('.category-reverse-trace dd').allTextContents(),['未记录','未记录','未记录']);
  await panel.getByRole('button',{name:'从资产库选择'}).click();
  const library=page.getByRole('dialog',{name:'选择分类反推来源',exact:true});
  await library.getByRole('button',{name:/合成库图/}).click();
  await library.waitFor({state:'detached'});
  assert.equal(await panel.locator('figcaption').textContent(),'合成库图');
  await panel.getByRole('combobox',{name:'最近成片',exact:true}).selectOption('work');
  assert.equal(await panel.locator('figcaption').textContent(),'合成成片');
  const picture=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=12;canvas.height=16;
    canvas.getContext('2d').fillRect(0,0,8,12);
    return canvas.toDataURL().split(',')[1];
  });
  await panel.locator('input[type=file]').setInputFiles({name:'合成临时图.png',mimeType:'image/png',buffer:Buffer.from(picture,'base64')});
  await panel.getByText('合成临时图.png',{exact:true}).waitFor();
  const localUrl=await panel.locator('figure img').getAttribute('src');
  assert.match(localUrl,/^blob:/);
  await panel.getByRole('button',{name:'使用当前样片'}).click();
  assert.equal(await page.evaluate(url=>fetch(url).then(()=>false,()=>true),localUrl),true);

  const layouts=[];
  for(const width of [375,570,970,1024,1440]){
    await page.setViewportSize({width,height:900});
    const size=await panel.evaluate(dialog=>{
      const grid=dialog.querySelector('.category-reverse-grid');
      const scroll=dialog.querySelector('.modal-body');
      return {viewport:innerWidth,columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length,
        modalBodyWidth:scroll.clientWidth,modalScrollWidth:scroll.scrollWidth};
    });
    assert.ok(size.modalScrollWidth<=size.modalBodyWidth+1,JSON.stringify(size));
    assert.equal(size.columns,width>800?3:1);
    layouts.push(size);
    if(width===375||width===1440)await page.screenshot({path:join(output,width+'-category-reverse.png')});
  }
  await page.keyboard.press('Escape');
  await panel.waitFor({state:'detached'});
  assert.equal(await entry.evaluate(button=>document.activeElement===button),true);
  assert.equal(await page.getByRole('combobox',{name:'反推方案',exact:true}).inputValue(),originalRecipe);
  assert.equal(await page.getByRole('textbox',{name:'创作提示词'}).inputValue(),initialDraft);
  assert.equal(await page.getByRole('combobox',{name:'反推方式',exact:true}).inputValue(),'legacy');
  const calls=await page.evaluate(offset=>window.categoryFixture.calls.slice(offset),beforeCalls);
  assert.ok(calls.every(call=>['state','status','asset.get','categoryReverse.request:list','categoryReverse.request:preview'].includes(call)),JSON.stringify(calls));
  assert.deepEqual(errors,[]);
  assert.deepEqual(remote,[]);
  const result={browser:browser.version(),scope:'实际 App 与合成只读 RPC',wholeOnlyPreviewRows:wholeRows,
    overrides:true,sourceRoutes:4,localUrlRevoked:true,savedLegacyPromptCopied:true,unknownTraceSegments:3,
    layouts,errors,remoteRequests:remote.length,calls:[...new Set(calls)],mutationOrDispatchCalls:0};
  await writeFile(join(output,'read-only-browser.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result,null,2));
}finally{
  await browser.close();
  if(server.listening)await new Promise(resolveClose=>server.close(resolveClose));
}
