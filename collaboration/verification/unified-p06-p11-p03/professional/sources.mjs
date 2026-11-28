import {makeFixtures} from '../../p06-s2/scope/s2-fixtures.mjs';
import {createHash} from 'node:crypto';

export async function verify(runtime) {
  const {page,okay,records,report,assert}=runtime;
  page.setDefaultTimeout(10000);
  const {source,other,parentFixture,fixtureRows}=await makeFixtures(runtime);
  const dataUrl=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=4;canvas.height=2;return canvas.toDataURL();});
  const library=(await okay('asset.add',{name:'联合合成库图',dataUrl,setDraft:false})).id;
  const parent=await parentFixture();
  const recentId=parent.resultAssetId??parent.assetId??other;
  const [recent]=await records([{table:'assets',key:recentId}]);
  await fixtureRows([{table:'assets',value:{...recent,kind:'result',name:'联合合成成片'}}]);
  const draft=(await okay('state')).draft;
  await okay('draft.save',{...draft,expectedDraft:draft,sourceId:source});
  await page.reload();
  await page.getByRole('button',{name:'分类反推',exact:true}).first().click();
  const panel=page.getByRole('dialog',{name:'分类反推'});
  const button=name=>panel.getByRole('button',{name,exact:true});
  await panel.getByRole('checkbox',{name:'整体提示词反推',exact:true}).check();
  await page.evaluate(()=>{
    window.sourceChecks=[];
    const send=chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage=async(...args)=>{
      const answer=await send(...args);
      if(args[0]?.op==='categoryReverse.request'&&args[0].request.op==='preview')
        window.sourceChecks.push({request:args[0].request,answer});
      return answer;
    };
  });
  const bindings=[];
  async function expectSource(label,id){
    const count=await page.evaluate(()=>window.sourceChecks.length);
    await button('预检调用及费用').click();
    await page.waitForFunction(n=>window.sourceChecks.length>n,count);
    const {request,answer}=await page.evaluate(()=>window.sourceChecks.at(-1));
    assert.equal(request.sourceAssetId,id);
    assert.deepEqual(request.categories,[]);
    assert.deepEqual(request.overrides,{});
    assert.equal(answer.ok,true,answer.error);
    assert.equal(answer.data.canDispatch,false);
    assert.deepEqual(answer.data.rows.map(row=>row.id),['overall']);
    bindings.push({label,id,recipe:request.selectedRecipe,canDispatch:false});
  }
  const templateRows=async()=>(await records([{table:'templates'}]))[0];
  const initial=await templateRows();
  await button('使用当前样片').click();
  await expectSource('当前样片',source);
  await button('从资产库选择').click();
  await page.getByRole('dialog',{name:'选择分类反推来源'}).locator('[data-source-id="'+library+'"]').click();
  await expectSource('资产库',library);
  await panel.locator('label.field').filter({hasText:'最近成片'}).first().locator('select').selectOption(recentId);
  await expectSource('最近成片',recentId);
  const input=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=3;return c.toDataURL().split(',')[1]});
  const assets=async()=>(await records([{table:'assets'}]))[0];
  const before=(await assets()).length;
  await panel.locator('input[type="file"]').setInputFiles({name:'联合本地合成.png',mimeType:'image/png',buffer:Buffer.from(input,'base64')});
  await panel.getByText('本地图仅在当前面板临时预览。',{exact:true}).waitFor();
  assert.equal((await assets()).length,before);
  await button('保存为样片并用作本次来源').click();
  await panel.getByText('本地图仅在当前面板临时预览。',{exact:true}).waitFor({state:'detached'});
  const added=(await assets()).find(a=>a.name==='联合本地合成.png');
  assert.ok(added);
  await expectSource('本地明确保存',added.id);
  const grid=[];
  const categories={white:'白模',sketch:'线稿',wardrobe:'服装',hair:'发型',makeup:'妆容',pose:'姿态',scene:'场景',prop:'道具',lighting:'光影',composition:'构图'};
  const modes={text:'仅提示词',image:'仅图片',both:'图文输出'};
  await panel.getByRole('checkbox',{name:'整体提示词反推',exact:true}).uncheck();
  for(const binding of [...bindings].reverse()){
    if(binding.label==='最近成片')await panel.locator('label.field').filter({hasText:'最近成片'}).first().locator('select').selectOption(recentId);
    if(binding.label==='资产库'){
      await button('从资产库选择').click();
      await page.getByRole('dialog',{name:'选择分类反推来源'}).locator('[data-source-id="'+library+'"]').click();
    }
    if(binding.label==='当前样片')await button('使用当前样片').click();
    for(const [category,label] of Object.entries(categories)){
      const toggle=panel.getByRole('checkbox',{name:label,exact:true});
      await toggle.check();
      for(const [mode,caption] of Object.entries(modes)){
        await panel.getByRole('radio',{name:caption,exact:true}).check();
        const n=await page.evaluate(()=>window.sourceChecks.length);
        await button('预检调用及费用').click();
        await page.waitForFunction(count=>window.sourceChecks.length>count,n);
        const {request,answer}=await page.evaluate(()=>window.sourceChecks.at(-1));
        assert.equal(request.sourceAssetId,binding.id);
        assert.deepEqual(request.categories,[category]);
        assert.equal(request.globalMode,mode);
        assert.equal(request.includeOverallPrompt,false);
        assert.deepEqual(request.overrides,{});
        assert.deepEqual(answer.data.issues,[]);
        assert.deepEqual(answer.data.rows.map(r=>[r.id,r.mode,r.available]),[[category,mode,false]]);
        assert.equal(answer.data.canDispatch,false);
        assert.equal(answer.data.totalCost,null);
        grid.push({source:binding.label,id:binding.id,category,mode,canDispatch:false});
      }
      await toggle.uncheck();
    }
  }
  assert.equal(new Set(grid.map(r=>[r.id,r.category,r.mode].join('/'))).size,120);
  report.cases.sourceCategoryMode=grid;
  const final=await okay('state');
  assert.equal(final.draft.sourceId,source);
  assert.deepEqual(await templateRows(),initial);
  assert.equal(final.jobs.length,0);
  report.cases.sources={bindings,localPreviewZeroWrites:true,draftSource:source,templates:initial.length,
    templatesSha256:createHash('sha256').update(JSON.stringify(initial)).digest('hex'),jobs:0};
}
