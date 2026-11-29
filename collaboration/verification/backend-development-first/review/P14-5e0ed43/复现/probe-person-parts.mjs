export async function verify({assert,page,okay,records,report}){
 page.setDefaultTimeout(9000);
 const color=['#e1ac95','#d08040','#70a080','#205878','#85419f','#458942','#4150a0'];
 const assets=[];
 for(const [i,shade] of color.entries()){
  const dataUrl=await page.evaluate(shade=>{
   const canvas=Object.assign(document.createElement('canvas'),{width:8,height:8});
   const context=canvas.getContext('2d');context.fillStyle=shade;context.fillRect(0,0,8,8);return canvas.toDataURL('image/png');
  },shade);
  assets.push(await okay('asset.add',{name:'P14 合成部件 '+i,dataUrl,setDraft:false}));
 }
 const card=await okay('card.save',{card:{name:'P14 合成部件核验人',sourceIds:[assets[0].id],mainSourceId:assets[0].id,referenceAssetIds:[]}});
 await page.reload();
 await page.getByRole('navigation',{name:'主导航',exact:true}).getByRole('button',{name:'人物卡',exact:true}).click();
 await page.locator('[data-character-edit="'+card.id+'"]').click();
 await page.getByText('人物部件版本',{exact:true}).click();
 const area=page.locator('details').filter({has:page.getByText('人物部件版本',{exact:true})});
 const read=()=>okay('assetWorkbench.request',{request:{op:'person.read',cardId:card.id}});
 const getBody=()=>area.locator('[aria-label="部件图片核对"]');
 const added=[];
 for(const [kind,slots] of [
    ['face',[['面部',1]]],['whole-body',[['正面',2],['侧面',3],['背面',4]]],
    ['headless-body',[['无头身体',5]]],['expression',[['表情',6]]],
 ]){
   const initial=await read();
   await area.getByLabel(/部件类型/).selectOption(kind);
   const stage=area.getByRole('button',{name:'登记候选',exact:true});
   for(const [i,[name,index]] of slots.entries()){
    assert.equal(await stage.isDisabled(),true);
    await area.getByLabel(new RegExp('^'+name+'素材')).selectOption(assets[index].id);
    if(i<slots.length-1)assert.equal(await stage.isDisabled(),true);
   }
   await stage.click();
   const sheet=getBody();
   await sheet.waitFor();
   assert.equal(await sheet.locator('img').count(),slots.length);
   const view=await read(),row=view.versions.find(v=>!initial.versions.some(old=>old.id===v.id));
   assert.equal(row.kind,kind);
   assert.equal(row.confirmed,false);
   const confirm=sheet.getByRole('button',{name:'确认部件版本',exact:true});
   assert.equal(await confirm.isDisabled(),true);
   await sheet.getByRole('checkbox',{name:'已核对人物归属、部件类型和视角',exact:true}).check();
   await confirm.click();
   await area.getByText('已确认部件版本',{exact:true}).waitFor();
   const checked=(await read()).versions.find(v=>v.id===row.id);
   assert.equal(checked.confirmed,true);
   added.push(checked);
 }
 await area.getByLabel(/已确认面部版本/).selectOption(added[0].id);
 await area.getByLabel(/已确认无头身体版本/).selectOption(added[2].id);
 const combine=area.getByRole('button',{name:'保存部件组合',exact:true});
 assert.equal(await combine.isDisabled(),true);
 await area.getByRole('checkbox',{name:'已核对这两个部件版本',exact:true}).check();
 await combine.click();
 await area.getByText('已保存面身部件组合',{exact:true}).waitFor();
 const composition=(await read()).compositions[0];
 assert.equal(composition.faceVersionId,added[0].id);
 assert.equal(composition.bodyVersionId,added[2].id);
 assert.equal(composition.available,true);
 assert.deepEqual((await okay('state')).cards.find(c=>c.id===card.id).referenceAssetIds,[]);
 assert.deepEqual(await records([{table:'jobs'}]),[[]]);
 report.cases.parts={card:card.id,added,composition,missingThirdViewDisablesStage:true,confirmationRequiresReview:true,
   explicitReferenceSelectionStaysEmpty:true,jobs:0};
}
