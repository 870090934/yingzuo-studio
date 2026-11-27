import assert from 'node:assert/strict';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

async function waitState(read,label,accepts){
  const deadline=Date.now()+8000;
  while(Date.now()<deadline){
    const state=await read('state');
    if(accepts(state))return state;
    await delay(50);
  }
  throw Error('未读到'+label);
}

async function writeReverseFixture(page,sourceId,body){
  await page.evaluate(({sourceId,body})=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('portrait-studio-v1',1);
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction('jobs','readwrite'),now=Date.now();
      tx.objectStore('jobs').put({
        id:'audit-reverse',groupId:'audit-reverse',index:0,snapshot:{mode:'prompt',ratio:'3:4',
          count:1,batch:'variants',prompt:'',sourceId,variables:{},preserve:[],provider:'codex'},
        kind:'reverse',status:body===undefined?'reversing':'done',stage:'P06 离线反推原记录',
        resultIds:[],createdAt:now,updatedAt:now,...(body===undefined?{}:{reversePrompt:body}),
      });
      tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error);};
    };
  }),{sourceId,body});
}

export async function verifyAuditEdit({page,send,sourceId,out,recipe}){
  const draftBody='  手改第一段，保留开头。\n\n手改第二段，保留结尾。  ';
  const sourceBody='离线原反推正文。\n\n原有分段。';
  const button=(name,where=page)=>where.getByRole('button',{name,exact:true});
  const textbox=page.getByRole('textbox',{name:'创作提示词',exact:true});
  const review=page.getByRole('dialog',{name:'核对反推正文',exact:true});
  const read=()=>send('state');
  const before=await read();
  await textbox.fill(draftBody);
  await waitState(send,'手改正文',state=>state.draft.prompt===draftBody&&state.draft.promptEdited===true);
  await writeReverseFixture(page,sourceId);
  await page.reload();
  await textbox.waitFor();
  assert.equal(await textbox.inputValue(),draftBody);
  await writeReverseFixture(page,sourceId,sourceBody);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const load=page.getByRole('button',{name:/已有反推结果.*载入提示词/});
  await load.waitFor();
  assert.equal(await textbox.inputValue(),draftBody);
  await load.click();
  await review.waitFor();
  assert.equal(await review.locator('.prompt-record').first().textContent(),draftBody);
  assert.equal(await review.locator('.prompt-record').last().textContent(),sourceBody);
  assert.equal(await button('确认载入正文',review).isDisabled(),true);
  await page.screenshot({path:join(out,'反推正文-保留手改段落.png')});
  await button('取消',review).click();
  await review.waitFor({state:'hidden'});
  assert.equal((await read()).draft.prompt,draftBody);
  await load.click();
  const append=review.getByRole('radio',{name:'保留当前各段，在末尾追加反推正文',exact:true});
  await append.check();
  await button('确认载入正文',review).click();
  await review.waitFor({state:'hidden'});
  const appended=draftBody+'\n\n'+sourceBody;
  await waitState(send,'原字符保留且追加完成',state=>state.draft.prompt===appended&&state.draft.promptEdited===true);
  assert.equal((await read()).draft.promptSourceId,undefined);

  await load.click();
  const peer=await page.context().newPage();
  try{
    await peer.goto(page.url());
    const peerBody=appended+'\n\n另一窗口新写的一段。';
    const state=await read();
    assert.equal(await peer.evaluate(async ({draft,prompt})=>{
      const answer=await chrome.runtime.sendMessage({portraitStudio:1,op:'draft.save',...draft,
        prompt,expectedDraft:draft,promptEdited:true});
      return answer.ok&&answer.data.saved;
    },{draft:state.draft,prompt:peerBody}),true);
    await page.bringToFront();
    await review.getByRole('radio',{name:'用反推正文替换整份草稿正文',exact:true}).check();
    await button('确认载入正文',review).click();
    await review.getByRole('alert').getByText(/草稿已变化|草稿已更新/).waitFor();
    assert.equal((await read()).draft.prompt,peerBody);
    await button('取消',review).click();
    await review.waitFor({state:'hidden'});
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(body=>document.querySelector('.prompt-editor')?.value===body,peerBody,{timeout:8000});
    const otherSource=before.assets.find(asset=>asset.id!==sourceId&&!asset.deletedAt);
    assert.ok(otherSource);
    await page.getByTitle('从资产库选样片',{exact:true}).click();
    await page.locator('[data-asset-id="'+otherSource.id+'"]').getByRole('button',{name:'选作样片',exact:true}).click();
    const changed=await waitState(send,'切换新样片',state=>state.draft.sourceId===otherSource.id);
    assert.equal(changed.draft.prompt,peerBody);
  }finally{await peer.close();}
  const result={manualLateResultPreserved:true,exactAppend:true,concurrentChangeRefused:true,retainedWhenSourceChanged:true};
  if(recipe)result.recipe=await verifyExactRecipe({page,send,out});
  return result;
}

async function verifyExactRecipe({page,send,out}){
  const seed={id:'',kind:'generation',name:'P09 固定版本配方',category:'隔离验证',description:'',
    instruction:'固定版本的配方。一段本机合成验证指令。',preserve:[],change:[],variables:[],mode:'reference',
    count:1,ratio:'3:4',identityStrategy:'none',version:0,isDefault:false,sortOrder:0,createdAt:0,updatedAt:0};
  const one=await send('template.save',{template:seed});
  const library=page.getByRole('navigation',{name:'主导航',exact:true}).getByRole('button',{name:'专业库',exact:true});
  await library.click();
  await page.getByRole('button',{name:'打开方案库',exact:true}).click();
  const templates=page.getByRole('dialog',{name:'方案库',exact:true});
  await templates.getByRole('button',{name:'生图配方',exact:true}).click();
  const tile=templates.locator('article').filter({hasText:one.name});
  const openReview=()=>tile.getByRole('button',{name:'使用这套',exact:true}).click();
  await openReview();
  const review=page.getByRole('dialog',{name:'确认采用指定方案版本',exact:true});
  await review.getByText(one.name+' · v'+one.version,{exact:true}).waitFor();
  const before=await send('state');
  const two=await send('template.save',{template:{...one,instruction:'同一来源的新版本。'}});
  assert.equal(two.id,one.id);assert.equal(two.version,one.version+1);
  await review.getByText(/此方案版本已变化或已移除/).waitFor();
  assert.equal(await review.getByRole('button',{name:'采用此版本',exact:true}).isDisabled(),true);
  const normalizeDefaultMask=draft=>({...draft,inputs:{...draft.inputs,sketch:draft.inputs?.sketch??false}});
  assert.deepEqual(normalizeDefaultMask((await send('state')).draft),normalizeDefaultMask(before.draft));
  await review.getByRole('button',{name:'取消采用',exact:true}).click();
  await openReview();
  await review.getByText(two.name+' · v'+two.version,{exact:true}).waitFor();
  await page.screenshot({path:join(out,'专业库-确认真实方案版本.png')});
  await review.getByRole('button',{name:'采用此版本',exact:true}).click();
  await review.waitFor({state:'hidden'});
  const state=await waitState(send,'确认后的方案',state=>state.draft.inputs?.generationRecipeId===two.id);
  assert.equal(state.draft.prompt,before.draft.prompt);
  assert.deepEqual(state.jobs,before.jobs);
  await page.getByRole('button',{name:'返回工作台',exact:true}).click();
  const dock=page.getByRole('region',{name:'全局生成控制栏',exact:true});
  await dock.getByText('配方、参考与生成设置',{exact:true}).click();
  const direct=dock.getByRole('combobox',{name:'本次生图配方',exact:true});
  await direct.selectOption('');
  await waitState(send,'回到当前正文',state=>!state.draft.inputs?.generationRecipeId);
  await direct.selectOption(two.id);
  await review.getByText(two.name+' · v'+two.version,{exact:true}).waitFor();
  await review.getByText(two.id,{exact:true}).waitFor();
  await review.getByRole('button',{name:'采用此版本',exact:true}).click();
  await review.waitFor({state:'hidden'});
  const directState=await waitState(send,'从底栏确认同一修订',state=>state.draft.inputs?.generationRecipeId===two.id);
  assert.equal(directState.draft.prompt,before.draft.prompt);
  assert.deepEqual(directState.jobs,before.jobs);
  await direct.selectOption('');
  const cleared=await waitState(send,'清空所选方案以检查提交竞争',state=>!state.draft.inputs?.generationRecipeId);
  await direct.selectOption(two.id);
  await review.getByText(two.name+' · v'+two.version,{exact:true}).waitFor();
  await page.evaluate(template=>{
    const send=chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage=async(message,...args)=>{
      if(message.op==='template.adoptExact'){
        chrome.runtime.sendMessage=send;
        const updated=await send({portraitStudio:1,op:'template.save',template:{...template,instruction:'并发保存的新版。'}});
        if(!updated.ok)throw Error('离线验收无法发起新版保存');
      }
      return send(message,...args);
    };
  },two);
  await review.getByRole('button',{name:'采用此版本',exact:true}).click();
  await review.getByRole('alert').getByText(/方案版本已变化|方案已变化/).waitFor();
  const raced=await send('state');
  assert.ok(raced.templates.some(item=>item.id===two.id&&item.version===two.version+1));
  assert.deepEqual(raced.draft,cleared.draft);
  await review.getByRole('button',{name:'取消采用',exact:true}).click();
  return {templateId:two.id,version:two.version,sameVersionOnBothEntries:true,
    olderVersionRefused:true,concurrentVersionAtCommitRefused:true,draftTextUnchanged:true};
}
