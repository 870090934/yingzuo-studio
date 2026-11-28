import {createHash} from 'node:crypto';
import {makeFixtures} from '../../../p06-s2/scope/s2-fixtures.mjs';

const groups = [
  ['结构参考',[['white','白模'],['sketch','线稿']]],
  ['人物造型',[['wardrobe','服装'],['hair','发型'],['makeup','妆容']]],
  ['人物演绎',[['pose','姿态']]],
  ['画面元素',[['scene','场景'],['prop','道具'],['lighting','光影'],['composition','构图']]],
];
const modes={text:'仅提示词',image:'仅图片',both:'图文输出'};
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

export async function verify(runtime) {
  const {page,assert,okay,rpc,records,report}=runtime;
  const {source,other,fixtureRows,parentFixture}=await makeFixtures(runtime);
  const [otherMeta]=await records([{table:'assets',key:other}]);
  await parentFixture();
  await fixtureRows([{table:'assets',value:{...otherMeta,kind:'result',name:'本岗合成成片'}}]);
  const draft=(await okay('state')).draft;
  await okay('draft.save',{...draft,expectedDraft:draft,sourceId:source});
  await page.reload();
  await page.getByRole('button',{name:'分类反推',exact:true}).first().click();
  const panel=page.getByRole('dialog',{name:'分类反推',exact:true});
  const check=panel.getByRole('button',{name:'预检调用及费用'});
  const box=name=>panel.getByRole('checkbox',{name,exact:true});
  const button=name=>panel.getByRole('button',{name,exact:true});
  await panel.waitFor();
  await page.evaluate(()=>{
    window.p03preview=[];
    const original=chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage=async(...args)=>{
      const answer=await original(...args);
      if(args[0]?.op==='categoryReverse.request'&&args[0].request.op==='preview')
        window.p03preview.push({request:args[0].request,result:answer});
      return answer;
    };
  });
  async function fromPanel(){
    const count=await page.evaluate(()=>window.p03preview.length);
    await check.click();
    await page.waitForFunction(n=>window.p03preview.length>n,count);
    const {request,result}=await page.evaluate(()=>window.p03preview.at(-1));
    assert.equal(result.ok,true);
    return {request,summary:result.data};
  }
  const host=request=>rpc('categoryReverse.request',{request});
  const templates=(await records([{table:'templates'}]))[0];
  const allBefore=hash(templates);
  const recipe=templates.find(t=>t.kind==='reverse'&&!t.deletedAt);
  assert.ok(recipe);
  await button('使用当前样片').click();
  const checks=[];
  for(const [label,items] of groups) {
    const field=panel.getByRole('group',{name:label,exact:true});
    assert.deepEqual(await field.locator('label').allTextContents(),items.map(([,name])=>name));
    for(const [id,name] of items) {
      await box(name).check();
      for(const [mode,display] of Object.entries(modes)){
        await panel.getByRole('radio',{name:display,exact:true}).check();
        const {request,summary}=await fromPanel();
        assert.deepEqual(request.categories,[id]);
        assert.deepEqual(request.overrides,{});
        assert.equal(request.globalMode,mode);
        assert.equal(request.includeOverallPrompt,false);
        assert.deepEqual(summary.issues,[]);
        assert.deepEqual(summary.rows.map(row=>[row.id,row.mode,row.explicit,row.available,row.plannedCalls]),[[id,mode,false,false,null]]);
        assert.equal(summary.canDispatch,false);assert.equal(summary.totalCost,null);assert.equal(summary.unit,null);
        checks.push({group:label,id,mode,reason:summary.rows[0].reason,plannedCalls:null,totalCost:null});
      }
      await box(name).uncheck();
    }
  }
  report.cases.matrix={passed:true,checks};
  await panel.getByRole('radio',{name:modes.image,exact:true}).check();
  await box('白模').check();await box('服装').check();
  await button('高级选项').click();
  const clothing=panel.getByRole('combobox',{name:'服装输出方式'});
  await clothing.selectOption('image');
  assert.deepEqual((await fromPanel()).request.overrides,{wardrobe:'image'});
  await panel.getByRole('radio',{name:modes.both,exact:true}).check();
  assert.deepEqual((await fromPanel()).summary.rows.map(r=>[r.id,r.mode,r.explicit]),[['white','both',false],['wardrobe','image',true]]);
  await button('收起高级选项').click();
  await box('服装').uncheck();
  assert.deepEqual((await fromPanel()).request.overrides,{});
  await box('服装').check();await button('高级选项').click();
  assert.equal(await clothing.inputValue(),'image');
  await button('恢复全局').click();
  assert.deepEqual((await fromPanel()).request.overrides,{});
  await clothing.selectOption('text');await button('收起高级选项').click();
  await box('整体提示词反推').check();
  await panel.getByRole('combobox',{name:'整体反推配方'}).selectOption(recipe.id);
  const combined=await fromPanel();
  assert.equal(combined.summary.rows.find(r=>r.id==='overall').mode,'text');
  await box('白模').uncheck();await box('服装').uncheck();
  const only=await fromPanel();
  assert.deepEqual(only.request.categories,[]);assert.deepEqual(only.request.overrides,{});
  assert.equal(only.request.selectedRecipe.recipeId,recipe.id);
  assert.equal(only.request.selectedRecipe.revision,recipe.version);
  assert.deepEqual(only.summary.rows.map(r=>[r.id,r.mode]),[['overall','text']]);
  report.cases.inheritance={passed:true,equalOverrideRetained:true,deselectionRemovedFromRequest:true,reselectionRestored:true,explicitResetRemovedKey:true};
  report.cases.overall={passed:true,categories:only.request.categories,overrides:only.request.overrides,
    selectedRecipe:{id:recipe.id,revision:recipe.version,instructionSha256:hash(recipe.instruction)},rows:only.summary.rows.map(r=>r.id)};
  const conditions=[
    ['过期版本',{selectedRecipe:{...only.request.selectedRecipe,revision:recipe.version+1}},/配方已变化/],
    ['无配方',{selectedRecipe:null},/请选取已保存的整体反推配方/],
    ['缺源',{sourceAssetId:'p03-no-such-source'},/选择一张来源图片/]
  ];
  await fixtureRows([{table:'assets',value:{...otherMeta,categoryReverseMaterial:{referenceOnly:true,key:'p03-synthetic-no-send'}}}]);
  conditions.push(['来源授权记录缺失',{sourceAssetId:other},/选择一张来源图片|未获本次发送授权/]);
  report.cases.refusals={};
  const stale=await host(only.request);
  assert.equal(stale.ok,false);
  assert.match(stale.error,/选项已变化/);
  report.cases.refusals['重复使用旧意图']=[stale.error];
  let sequence=Number(only.request.intentId);
  for(const [name,patch,reason] of conditions){
    sequence=Math.max(Date.now(),sequence+1);
    const result=await host({...only.request,...patch,intentId:String(sequence)});
    const issues=result.ok?result.data.issues:[result.error];
    assert.ok(issues.some(issue=>reason.test(issue)),name+': '+issues.join(' / '));
    assert.ok(!result.ok||!result.data.canDispatch);
    report.cases.refusals[name]=issues;
  }
  await fixtureRows([{table:'assets',value:{...otherMeta,kind:'result',name:'本岗合成成片'}}]);
  assert.equal(hash((await records([{table:'templates'}]))[0]),allBefore);
  assert.deepEqual(await records([{table:'jobs'}]),[[]]);
  report.cases.preservation={passed:true,recipeCount:templates.length,allRecipeRowsSha256:allBefore,ordinaryJobs:0};
}
