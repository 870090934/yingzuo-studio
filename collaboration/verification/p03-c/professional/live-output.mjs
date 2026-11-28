import {createHash} from 'node:crypto';
import {makeFixtures} from '../../p06-s2/scope/s2-fixtures.mjs';

export async function verify(runtime){
 const {page,okay,rpc,assert,report}=runtime;
 const {source,fixtureRows}=await makeFixtures(runtime);
 const original=await okay('state');
 const digest=items=>createHash('sha256').update(JSON.stringify(items)).digest('hex');
 const recipes=digest(original.templates);
 await okay('draft.save',{...original.draft,expectedDraft:original.draft,sourceId:source});
 await page.reload();await page.getByRole('button',{name:'分类反推',exact:true}).first().click();
 const panel=page.getByRole('dialog',{name:'分类反推',exact:true});
 const button=name=>panel.getByRole('button',{name,exact:true});
 await button('使用当前样片').click();
 await panel.getByRole('radio',{name:'图文输出',exact:true}).check();
 for(const label of ['服装','妆容'])await panel.getByRole('checkbox',{name:label,exact:true}).check();
 await button('预检调用及费用').click();
 if(process.env.P03C_VARIANT==='original'){
  await button('预检调用及费用').waitFor();
  const preview=await okay('categoryReverse.request',{request:{op:'preview',categories:['wardrobe','makeup'],globalMode:'both',overrides:{},includeOverallPrompt:false,sourceAssetId:source}});
  assert.equal(preview.canDispatch,false);assert.equal(preview.totalCost,null);assert.equal(preview.unit,null);
  assert.equal(await button('核对离线任务').count(),0);
  assert.deepEqual(await okay('categoryReverse.request',{request:{op:'list',sourceAssetId:source}}),[]);
  report.cases.stock={canDispatch:false,totalCost:null,batches:0};return;
 }
 await button('核对离线任务').click();
 await page.getByRole('button',{name:'确认运行离线任务',exact:true}).click();
 const garment=panel.locator('[data-category="wardrobe"]'),makeup=panel.locator('[data-category="makeup"]');
 await garment.getByRole('button',{name:'查看图片结果',exact:true}).waitFor();
 assert.equal(await garment.getByRole('button',{name:'查看文字结果',exact:true}).count(),0);
 await makeup.getByRole('button',{name:'查看文字结果',exact:true}).click();
 const host=request=>okay('categoryReverse.request',{request});
 const [batch]=await host({op:'list',sourceAssetId:source});
 const results=[];
 for(const child of batch.children){
  for(const a of child.attempts){
   if(a.state==='failed'){
    assert.equal(child.categoryId,'wardrobe');assert.equal(a.track,'text');assert.equal(a.outputId,undefined);
    results.push({category:child.categoryId,attemptId:a.attemptId,track:a.track,state:a.state});continue;
   }
   assert.equal(a.state,'succeeded');
   const o=await host({op:'output-read',outputId:a.outputId,outputRevision:1,sourceAssetId:source});
   const actions=await host({op:'discover-actions',outputId:a.outputId,outputRevision:1});
   assert.equal(o.identity.callId,a.callId);assert.equal(o.identity.attemptId,a.attemptId);
   assert.equal(o.identity.outputSetId,child.outputSetId);
   const result={category:child.categoryId,identity:o.identity,state:a.state};
   if(a.track==='image'){
    assert.equal(o.text,undefined);assert.match(o.imageUrl,/^data:image/);
    assert.equal(actions.actions.adoptParameters.available,false);
    const no=await rpc('categoryReverse.request',{request:{op:'body-read',identity:o.identity,purpose:'copy'}});
    assert.equal(no.ok,false);assert.equal(no.data,undefined);
    result.imageOnly=true;
   }else{
    assert.equal(child.categoryId,'makeup');assert.ok(o.text?.trim());assert.equal(o.imageUrl,undefined);
    const body=await host({op:'body-read',identity:o.identity,purpose:'copy'});
    assert.deepEqual(body,{text:o.text});
    result.textDigest=digest(body.text);result.targets=actions.parameterTargets;
   }
   results.push(result);
  }
 }
 const readMeta=async id=>(await runtime.records([{table:'meta',key:id}]))[0]?.value;
 const putMeta=async (id,value)=>fixtureRows([{table:'meta',value:{id,value}}]);
 const make=batch.children.find(c=>c.categoryId==='makeup');
 const textId=make.attempts.find(a=>a.track==='text').outputId;
 const imageId=make.attempts.find(a=>a.track==='image').outputId;
 const read=o=>host({op:'output-read',outputId:o,outputRevision:1,sourceAssetId:source});
 const output=await read(textId), image=await read(imageId);
 const grantKey=id=>'category-reverse:grant:'+id;
 const textGrant=await readMeta(grantKey(textId));
 const imageGrant=await readMeta(grantKey(imageId));
 const select=o=>({...o.identity,selections:{saveAsset:true,referenceImage:false,adoptParameters:false}});
 const save=await host({op:'preview-actions',rows:[select(output),select(image)]});
 assert.equal(save.canConfirm,true);
 await host({op:'confirm-actions',previewId:save.previewId,previewDigest:save.previewDigest,operationId:crypto.randomUUID()});
 const saved=await readMeta('category-reverse:material:'+textId+':1');
 assert.equal(saved.originalText,output.text);
 const imageMaterial=await readMeta('category-reverse:material:'+imageId+':1');
 await makeup.getByRole('button',{name:'查看文字结果',exact:true}).click();
 const shown=panel.locator('[data-output-id="'+textId+'"]');
 await shown.locator('summary').click();
 await page.waitForFunction(({id,t})=>document.querySelector('[data-output-id="'+id+'"] .prompt-record')?.textContent===t,{id:textId,t:output.text});
 const description=output.trace.find(p=>p.key==='returnedDescription').text;
 assert.equal(description,output.text);
 const desc=shown.locator('dl > div').nth(2).locator('.category-reverse-trace-text');
 assert.equal(await desc.innerText(),description);
 await putMeta(grantKey(textId),{...textGrant,grantRevision:2,traceRights:{...textGrant.traceRights,returnedDescription:[]}});
 await page.waitForFunction(id=>document.querySelector('[data-output-id="'+id+'"] .prompt-record')?.textContent==='此版正文受限',textId,{timeout:12000});
 assert.equal(await desc.innerText(),'受限');
 assert.equal((await read(textId)).text,undefined);
 await putMeta(grantKey(textId),{...textGrant,grantRevision:3,bodyRights:{...textGrant.bodyRights,purposes:[]}});
 assert.equal((await read(textId)).text,undefined);
 assert.equal((await read(textId)).trace.find(p=>p.key==='returnedDescription').text,description);
 const readAsset=()=>host({op:'asset-trace',assetId:imageMaterial.assetId,purpose:'view'});
 const publicTrace=(await readAsset()).trace.find(p=>p.key==='submittedPrompt');
 assert.ok(publicTrace.text);
 await page.reload();await page.getByRole('button',{name:'我的资产',exact:true}).first().click();
 const tile=page.locator('[data-asset-id="'+imageMaterial.assetId+'"]');
 await tile.locator('button.image-button').click();
 const detail=page.locator('details').filter({has:page.locator('summary',{hasText:'提示词查看'})}).last();
 const summary=detail.locator('summary');
 await summary.click();
 const display=detail.locator('dl > div').nth(1).locator('.category-reverse-trace-text');
 await page.waitForFunction(t=>Array.from(document.querySelectorAll('details[open] .category-reverse-trace-text')).some(el=>el.textContent===t),publicTrace.text);
 await putMeta(grantKey(imageId),{...imageGrant,grantRevision:2,traceRights:{...imageGrant.traceRights,submittedPrompt:[]}});
 assert.equal((await readAsset()).trace.find(p=>p.key==='submittedPrompt').text,undefined);
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.testClipboard=text;}},configurable:true}));
 await page.evaluate(()=>{window.testClipboard='资产追溯原剪贴板';});
 const deniedCopy=detail.locator('dl > div').nth(1).getByRole('button');
 await deniedCopy.click();
 await detail.getByText('当前无权复制此段。',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>window.testClipboard),'资产追溯原剪贴板');
 const clearedWhileOpen=await display.filter({hasText:'受限'}).waitFor({timeout:7000}).then(()=>true,()=>false);
 report.cases.assetOpenRevocation={clearedWhileOpen,priorTextVisibleAfterSevenSeconds:!clearedWhileOpen&&(await display.innerText())===publicTrace.text};
 assert.equal(await detail.getAttribute('open'),'');
 const otherPart=(await readAsset()).trace.find(p=>p.key==='originalInstruction');
 assert.ok(otherPart.text);assert.equal(await detail.locator('dl > div').first().locator('.category-reverse-trace-text').innerText(),otherPart.text);
 report.cases.assetOpenRevocation.openAndSiblingAllowed=true;report.cases.assetOpenRevocation.clipboardUnchanged=true;
 await summary.click();await summary.click();
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('details[open] dl > div:nth-child(2) .category-reverse-trace-text')).some(el=>el.textContent==='受限'));
 assert.equal(await display.innerText(),'受限');
 assert.ok(clearedWhileOpen,'资产详情保持展开时，撤去查看权后仍显示旧追溯文本；重新打开已受限');
 report.cases.saved={bodyAndDescriptionInitiallyVisible:true,bothRemovedByRefresh:true,independentBodyRevocation:true,originalSavedDigest:digest(saved.originalText),
  assetId:imageMaterial.assetId,savedImageSegment:digest(publicTrace.text),reopenedAssetRestricted:true};
 assert.equal(results.length,4);
 assert.equal(digest((await okay('state')).templates),recipes);
 report.cases.offline={batchId:batch.batchId,results,recipes,unit:'本地合成单位'};
}
