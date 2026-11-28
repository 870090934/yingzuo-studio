import {createHash} from 'node:crypto';
import {makeFixtures} from '../../p06-s2/scope/s2-fixtures.mjs';

export async function verify(runtime){
 const {page,okay,rpc,assert,report}=runtime;
 const {source}=await makeFixtures(runtime);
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
 assert.equal(results.length,4);
 assert.equal(digest((await okay('state')).templates),recipes);
 report.cases.offline={batchId:batch.batchId,results,recipes,unit:'本地合成单位'};
}
