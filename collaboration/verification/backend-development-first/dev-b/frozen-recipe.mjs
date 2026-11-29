import {archive} from './frozen-workbench.mjs';

export async function verify(h) {
  const {assert,page,records,report}=h;
  page.setDefaultTimeout(10000);
  const button=(name,root=page)=>root.getByRole('button',{name,exact:true});
  const first=await archive(h,'合成正文另存原作品','#a53d50');
  const tables=['assets','images','jobs','creations','cards','templates','meta'];
  const stable=await records(tables.map(table=>({table})));
  const local=await page.evaluate(()=>chrome.storage.local.get(['draft','prefs']));
  await page.reload();
  const nav=page.getByRole('navigation',{name:'主导航',exact:true});
  await button('我的资产',nav).click();
  await button(first.name).click();
  await page.getByText('查看作品冻结方案与差异',{exact:true}).click();
  const review=page.getByRole('region',{name:'作品冻结正文恢复'});
  await button('选择还原作品正文',review).click();
  await review.getByLabel(/作品正文片段/).selectOption('panel');
  await review.getByText('另存所选正文为配方',{exact:true}).click();
  await review.getByLabel(/新配方名称/).fill('联验作品所选正文');
  await button('预览另存配方',review).click();
  const preview=review.getByRole('region',{name:'作品另存配方预览'});
  await preview.getByText('原冻结手写正文',{exact:true}).waitFor();
  assert.match(await preview.innerText(),/3:4 · 纯文字生图配方/);
  await button('取消另存配方',preview).click();
  assert.deepEqual(await records(tables.map(table=>({table}))),stable);
  await button('预览另存配方',review).click();
  await page.evaluate(()=>{
    const send=chrome.runtime.sendMessage.bind(chrome.runtime);
    window.recipeWire=[];
    chrome.runtime.sendMessage=async (payload,...args)=>{
      if(payload.op!=='creation.restore')return send(payload,...args);
      window.recipeWire.push(structuredClone(payload.request));
      const result=await send(payload,...args);
      if(payload.request.op==='recipe-save'&&result.ok)throw new Error('合成验证丢弃已提交的回复');
      return result;
    };
  });
  await button('确认另存新配方',preview).click();
  const check=review.getByRole('button',{name:/核对配方另存原号/});
  await check.waitFor();
  await check.click();
  await review.getByText(/已另存 联验作品所选正文 · v1 · 原操作/).waitFor();
  const operations=await page.evaluate(()=>window.recipeWire);
  assert.deepEqual(operations.map(operation=>operation.op),['recipe-save','recipe-check']);
  assert.equal(operations[0].operationId,operations[1].operationId);
  const updated=await records(tables.map(table=>({table})));
  assert.deepEqual(updated.slice(0,5),stable.slice(0,5));
  assert.equal(updated[5].length,stable[5].length+1);
  const saved=updated[5].find(template=>template.name==='联验作品所选正文');
  assert.equal(saved.instruction,'原冻结手写正文');
  assert.equal(saved.ratio,'3:4');
  assert.equal(saved.isDefault,false);
  assert.deepEqual(await page.evaluate(()=>chrome.storage.local.get(['draft','prefs'])),local);
  await review.getByLabel(/新配方名称/).fill('不应落库的旧版本');
  await button('预览另存配方',review).click();
  await preview.waitFor();
  await h.worker.evaluate(async creation=>{
    const db=await new Promise((resolve,reject)=>{
      const open=indexedDB.open('portrait-studio-v1');open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);
    });
    try {
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('creations','readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
        tx.objectStore('creations').put({...creation,createdAt:creation.createdAt+1});
      });
    } finally {db.close();}
  },first.creation);
  await button('确认另存新配方',preview).click();
  await review.getByText('作品已不可读取或冻结版本已变化',{exact:true}).waitFor();
  assert.equal(await check.count(),0);
  assert.deepEqual((await records([{table:'templates'},{table:'meta'}])),updated.slice(5));
  report.cases.frozenRecipe={creationId:first.creation.id,operationId:operations[0].operationId,recipeId:saved.id,
    selected:'panel',cancelZeroWrites:true,dropAfterCommitQueriedWithoutReplay:true,mode:'prompt',ratio:saved.ratio,
    oldCreationsAndDraftUnchanged:true,staleSourceDoesNotCreateOrKeepPending:true};
}
