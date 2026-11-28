import {verify as verifyDirector} from '../professional/director-catalogue.mjs';

export async function verify(runtime) {
  await verifyDirector(runtime);
  const {page,worker,report,assert,records,okay}=runtime;
  const panel=page.getByRole('complementary',{name:'创作助手',exact:true});
  const result=panel.getByRole('list',{name:'资产结果'});
  const assetName='G01 已准预览';
  const search=panel.getByRole('button',{name:'搜索资产',exact:true});
  const query=panel.getByRole('searchbox',{name:'名称、类型或标签'});
  const grantId='category-reverse:grant:g01-current';
  async function grant(revoked){
    await worker.evaluate(async({id,revoked})=>{
      const open=indexedDB.open('portrait-studio-v1');
      const db=await new Promise((resolve,reject)=>{open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);});
      try {
        await new Promise((resolve,reject)=>{
          const tx=db.transaction('meta','readwrite'),store=tx.objectStore('meta'),read=store.get(id);
          read.onsuccess=()=>store.put({...read.result,value:{...read.result.value,revoked,grantRevision:read.result.value.grantRevision+1}});
          tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
        });
      } finally {db.close();}
    },{id:grantId,revoked});
  }
  await grant(false);
  await query.fill(assetName);
  await search.click();
  await result.getByText(assetName,{exact:true}).waitFor();
  const before=Date.now();
  await grant(true);
  await result.getByText(assetName,{exact:true}).waitFor({state:'hidden',timeout:7000});
  report.cases.openAuthorityChanged={passed:true,observedMs:Date.now()-before};

  await grant(false);
  await page.evaluate(()=>{
    const send=chrome.runtime.sendMessage.bind(chrome.runtime);
    window.pausedSearch=false;
    chrome.runtime.sendMessage=async(...args)=>{
      const reply=await send(...args);
      if(args[0]?.op==='agent.read'&&args[0].request?.tool==='search_assets'&&!window.pausedSearch){
        window.pausedSearch=true;
        await new Promise(resolve=>{window.resumeSearch=resolve;});
      }
      return reply;
    };
  });
  await search.click();
  await page.waitForFunction(()=>!!window.resumeSearch);
  await panel.getByRole('button',{name:'收起侧栏',exact:true}).click();
  await grant(true);
  await page.getByRole('button',{name:'展开创作助手',exact:true}).click();
  await page.evaluate(()=>window.resumeSearch());
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await result.count(),0);
  await search.click();
  await panel.getByText('当前范围没有匹配的资产。',{exact:true}).waitFor();
  assert.equal((await records([{table:'jobs'}]))[0].length,0);
  report.cases.closedDuringDelivery={passed:true};

  // Hold a real successful read after the host returned it. Recycling the item broadcasts
  // the ordinary workspace change while the visible panel is still waiting on that read.
  await grant(false);
  await page.evaluate(()=>{window.pausedSearch=false;delete window.resumeSearch;});
  await search.click();
  await page.waitForFunction(()=>!!window.resumeSearch);
  await okay('asset.update',{ids:['g01-current'],patch:{deletedAt:true}});
  await search.waitFor({state:'visible'});
  await page.waitForFunction(()=>!document.querySelector('aside form button[type=submit]')?.disabled);
  await page.evaluate(()=>window.resumeSearch());
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await result.count(),0);
  await search.click();
  await panel.getByText('当前范围没有匹配的资产。',{exact:true}).waitFor();
  report.cases.authorityChangedDuringDelivery={passed:true};
}
