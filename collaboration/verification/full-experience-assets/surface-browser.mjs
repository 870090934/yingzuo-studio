import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {cp,mkdtemp,mkdir,readFile,realpath,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {build} from 'esbuild';
import {strFromU8,unzipSync} from 'fflate';

const evidence=process.argv[2];
assert(evidence,'提供隔离验收目录');
await mkdir(evidence,{recursive:true});
const root=await realpath(evidence);
assert.match(root,/^[A-Z]:\\YingzuoStudio\\verification\\full-experience-assets[\\-]/i);
const run=await mkdtemp(join(root,'surface-'));
const extension=join(run,'extension');
await cp(resolve('dist/extension'),extension,{recursive:true});
const manifestPath=join(extension,'manifest.json');
const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
manifest.permissions=manifest.permissions.filter(permission=>permission!=='nativeMessaging');
manifest.host_permissions=[];
manifest.content_scripts=[];
await writeFile(manifestPath,JSON.stringify(manifest));
const workerSha256=createHash('sha256').update(await readFile(join(extension,manifest.background.service_worker))).digest('hex');
const extensionId=createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex').slice(0,32)
 .replace(/./g,value=>'abcdefghijklmnop'[Number.parseInt(value,16)]);
await build({entryPoints:[join(import.meta.dirname,'fixture.tsx')],outfile:join(extension,'surface-fixture.js'),
 bundle:true,platform:'browser',target:'chrome120',define:{'process.env.NODE_ENV':'"production"'}});
await writeFile(join(extension,'index.html'),'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="ui.css"><div id="surface"></div><script src="surface-fixture.js" defer></script></html>');

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const context=await chromium.launchPersistentContext(join(run,'profile'),{
 headless:true,executablePath:process.env.CHROMIUM_PATH,offline:true,viewport:{width:1000,height:790},
 args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND',
  '--disable-extensions-except='+extension,'--load-extension='+extension]
});
const requests=[],errors=[],coverage={};
await context.route(/^https?:/i,route=>{requests.push(route.request().method());return route.abort();});
const page=await context.newPage();
page.on('pageerror',error=>errors.push(error.message));
const button=name=>page.getByRole('button',{name,exact:true});
const click=name=>button(name).click();
async function send(op,args={}){
 const response=await page.evaluate(message=>chrome.runtime.sendMessage({portraitStudio:1,...message}),{op,...args});
 assert.equal(response?.ok,true,response?.error??op);
 return response.data;
}
async function focus(locator){
 await locator.waitFor();
 await page.waitForFunction(element=>document.activeElement===element,await locator.elementHandle());
}
const snapshot=async()=>{const {assets,cards,draft,jobs,creations,prefs}=await send('state');return {assets,cards,draft,jobs,creations,prefs};};
async function backup(scope){
 const {token,total}=await send('backup.export',{scope});
 const buffer=Buffer.alloc(total);
 try{
  for(let offset=0;offset<total;){
   const result=await send('backup.downloadChunk',{token,offset});
   Buffer.from(result.data,'base64').copy(buffer,offset);
   assert(result.nextOffset>offset);
   offset=result.nextOffset;
  }
  const files=unzipSync(buffer);
  return {files:Object.keys(files).sort(),manifest:JSON.parse(strFromU8(files['manifest.json']))};
 }finally{await send('backup.release',{token});}
}
try{
 await page.addInitScript(()=>{
  const owned=new Set();
  const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);
  URL.createObjectURL=file=>{const url=create(file);owned.add(url);return url;};
  URL.revokeObjectURL=url=>{owned.delete(url);revoke(url);};
  window.fixtureObjectURLs=owned;
 });
 await page.goto('chrome-extension://'+extensionId+'/index.html?standalone=1');
 await button('独立人物页').waitFor();
 const pngs=await page.evaluate(()=>Array.from({length:16},(_,index)=>{
  const canvas=document.createElement('canvas');canvas.width=48;canvas.height=72;
  const g=canvas.getContext('2d');g.fillStyle='#416572';g.fillRect(0,0,48,72);
  g.fillStyle='#c9b2db';g.fillRect(3+index,8+index,14,30);
  return canvas.toDataURL('image/png');
 }));
 const ids=[];
 for(let i=0;i<pngs.length;i++)ids.push((await send('asset.add',{dataUrl:pngs[i],name:'合成素材 '+(i+1),setDraft:false})).id);
 assert.equal(new Set(ids).size,pngs.length);
 const card=await send('card.save',{card:{name:'合成人物',tags:[],description:'合成角色',sourceIds:ids.slice(0,2),mainSourceId:ids[0]}});
 // Seed a synthetic existing preview. Confirmation below uses the real card.confirm route.
 await page.evaluate(async({id,versionId})=>{
  const db=await new Promise((resolve,reject)=>{
   const req=indexedDB.open('portrait-studio-v1');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  await new Promise((resolve,reject)=>{
   const tx=db.transaction('cards','readwrite'),store=tx.objectStore('cards'),req=store.get(id);
   req.onsuccess=()=>store.put({...req.result,versions:[{id:'fixture-portrait',assetId:versionId,confirmed:false,createdAt:2}]});
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
  });
  db.close();
 },{id:card.id,versionId:ids[2]});
 await click('重读隔离资料');

 for(const host of ['旧素材弹窗','独立素材页']){
  await click(host);
  const inline=host==='独立素材页';
  const scrollHost=page.locator(inline?'[data-test-scroll]':'dialog[open] .modal-body');
  const search=page.getByRole('textbox',{name:'搜索资产'});
  await search.fill('合成素材');
  const tile=page.locator('[data-asset-id="'+ids[0]+'"] .image-button');
  await tile.scrollIntoViewIfNeeded();
  await tile.focus();
  const before=await scrollHost.evaluate(element=>element.scrollTop);
  assert(before>0,'覆盖实际滚动');
  await page.keyboard.press('Enter');
  const back=button('返回资产库');
  await focus(back);
  assert.equal(await scrollHost.evaluate(element=>element.scrollTop),0);
  await back.click();
  await focus(tile);
  assert.equal(await search.inputValue(),'合成素材');
  assert.ok(Math.abs(await scrollHost.evaluate(element=>element.scrollTop)-before)<=2);
  if(inline){
   await tile.focus();
   await page.keyboard.press('Enter');
   await focus(back);
   await send('asset.update',{ids:[ids[0]],patch:{deletedAt:1}});
   await page.getByText('此图片在回收站中',{exact:true}).waitFor();
   await back.click();
   await focus(search);
   await send('asset.update',{ids:[ids[0]],patch:{deletedAt:null}});
   await click('退出独立页');
  }else await page.keyboard.press('Escape');
 }
 coverage.p11={oldModalScrollAndFocus:true,inlineScrollAndFocus:true,deletedTileFallback:true,assets:ids.length};

 const beforeBrowse=await snapshot();
 await click('独立人物页');
 const edit=button('编辑 / 版本');
 await edit.click();
 await focus(button('全部人物卡'));
 await button('预览三视图 1').click();
 await focus(button('返回人物卡'));
 await click('返回人物卡');
 await focus(button('预览三视图 1'));
 await click('全身参考预审');
 await focus(page.getByRole('heading',{name:'全身参考预审'}));
 const beforeBody=await snapshot(),zipBefore=await backup({type:'card',id:card.id});
 const inputs=page.locator('.body-view-review input[type=file]');
 for(let i=0;i<3;i++){
  await inputs.nth(i).setInputFiles({name:'合成-'+i+'.png',mimeType:'image/png',buffer:Buffer.from(pngs[i].split(',')[1],'base64')});
 }
 await page.waitForFunction(()=>document.querySelectorAll('.body-view-review img[src^="blob:"]').length===3);
 assert.equal(await page.evaluate(()=>window.fixtureObjectURLs.size),3);
 const zipDuring=await backup({type:'card',id:card.id});
 assert.deepEqual(zipDuring.files,zipBefore.files);
 assert.deepEqual(zipDuring.manifest.cards,zipBefore.manifest.cards);
 assert.deepEqual(await snapshot(),beforeBody);
 await click('返回人物卡编辑');
 await focus(button('全身参考预审'));
 await page.waitForFunction(()=>window.fixtureObjectURLs.size===0);
 await click('全部人物卡');
 await focus(edit);
 await click('退出独立页');
 assert.deepEqual(await snapshot(),beforeBrowse);
 await click('独立人物页');
 await click('用于创作');
 await page.waitForFunction(id=>document.querySelector('[data-picked]')?.textContent===id,card.id);
 assert.deepEqual(await snapshot(),beforeBrowse,'独立承载只回传真实人物 ID，选择写入交 App');

 await click('独立人物页');
 await edit.click();
 await click('全身参考预审');
 await page.getByRole('textbox',{name:'体型与衣装基准'}).fill('旧身份的临时依据');
 await page.locator('.body-view-review input[type=file]').first().setInputFiles({
  name:'合成正面.png',mimeType:'image/png',buffer:Buffer.from(pngs[0].split(',')[1],'base64')
 });
 await page.getByRole('img',{name:'正面全身照片'}).waitFor();
 await send('card.save',{card:{...beforeBrowse.cards.find(item=>item.id===card.id),referenceAssetIds:[]}});
 await page.getByText('已保存的人物依据：合成人物 · 当前没有有效已选身份参考',{exact:true}).waitFor();
 await page.waitForFunction(()=>window.fixtureObjectURLs.size===0);
 assert.equal(await page.getByRole('img',{name:'正面全身照片'}).count(),0);
 assert.equal(await page.getByRole('textbox',{name:'体型与衣装基准'}).inputValue(),'');
 await click('返回人物卡编辑');
 await click('全部人物卡');
 await edit.click();
 const sources=page.locator('.source-grid .source-tile');
 await sources.nth(1).getByRole('button',{name:'设为主原照',exact:true}).click();
 await click('保存人物卡');
 await page.getByText('人物卡已保存',{exact:true}).waitFor();
 const saved=(await send('state')).cards.find(item=>item.id===card.id);
 assert.equal(saved.mainSourceId,ids[1]);
 assert.deepEqual(saved.referenceAssetIds,[]);
 assert.equal(saved.versions[0].confirmed,false);
 await click('退出独立页');

 await click('旧人物弹窗');
 await edit.click();
 await click('预览三视图 1');
 await click('确认并仅使用此版本');
 await page.getByText('已确认，创作参考只使用这张三视图',{exact:true}).waitFor();
 const accepted=(await send('state')).cards.find(item=>item.id===card.id);
 assert.equal(accepted.activeVersionId,'fixture-portrait');
 assert.deepEqual(accepted.referenceAssetIds,[ids[2]]);
 await click('全部人物卡');
 await click('用于创作');
 assert.equal((await send('state')).prefs.quick.characterId,card.id);
 assert.equal((await send('state')).jobs.length,0);
 coverage.p10={inlineCancelZeroWrites:true,explicitCardIdReturned:card.id,bodyUrlsReleased:3,staleBodyBasisCleared:true,
  cardSaveKeptExplicitEmpty:true,bodyCardZipUnchanged:true,legacyCardConfirmAndPick:true};

 const beforeReverse=await snapshot();
 await click('分类反推面板');
 const panel=page.getByRole('dialog',{name:'分类反推'});
 await panel.getByRole('button',{name:'从资产库选择'}).click();
 const picker=page.getByRole('dialog',{name:'选择分类反推来源'});
 await picker.locator('[data-source-id="'+ids[2]+'"]').click();
 await panel.getByRole('checkbox',{name:'整体提示词反推'}).check();
 await page.keyboard.press('Escape');
 await panel.waitFor({state:'detached'});
 assert.deepEqual(await snapshot(),beforeReverse);
 coverage.p03={existingPanel:true,existingPicker:true,openPickCancelZeroWrites:true};
 assert.deepEqual(requests,[]);
 assert.deepEqual(errors,[]);
 const result={version:manifest.version,extensionId,workerSha256,profile:run,chrome:context.browser()?.version(),
  scope:'real extension Store and UI components in isolated legacy/inline hosts; product App shell follows later',
  externalRequests:requests.length,pageErrors:errors.length,coverage};
 await writeFile(join(run,'result.json'),JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify(result));
}finally{await context.close();}
