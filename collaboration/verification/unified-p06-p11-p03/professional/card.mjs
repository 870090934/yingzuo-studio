import {makeFixtures} from '../../p06-s2/scope/s2-fixtures.mjs';

export async function verify(runtime){
  const {page,assert,okay,records,report}=runtime;
  page.setDefaultTimeout(10000);
  const {source,other}=await makeFixtures(runtime);
  const saved=await okay('card.save',{card:{name:'联合预审用合成对象',sourceIds:[source,other],mainSourceId:source,referenceAssetIds:[]}});
  assert.deepEqual(saved.referenceAssetIds,[]);
  assert.equal(saved.mainSourceId,source);
  await page.reload();
  const nav=page.getByRole('navigation',{name:'主导航',exact:true});
  await nav.getByRole('button',{name:'人物卡',exact:true}).click();
  await page.locator('[data-character-edit="'+saved.id+'"]').click();
  await page.getByText('已选择 0 张参与创作',{exact:true}).waitFor();
  await page.getByText('设为主原照',{exact:true}).click();
  await page.getByRole('button',{name:'保存人物卡',exact:true}).click();
  await page.waitForFunction(async arg=>{
    const s=await chrome.runtime.sendMessage({portraitStudio:1,op:'state'});
    return s.data.cards.find(c=>c.id===arg.id)?.mainSourceId===arg.other;
  },{id:saved.id,other});
  const after=(await okay('state')).cards.find(c=>c.id===saved.id);
  assert.deepEqual(after.sourceIds,[source,other]);
  assert.deepEqual(after.referenceAssetIds,[]);
  assert.deepEqual(after.versions,[]);
  const beforeReview=await records(['cards','assets','jobs','templates','creations'].map(table=>({table})));
  const edit=page.locator('[data-character-edit="'+saved.id+'"]');
  if(await edit.isVisible())await edit.click();
  await page.getByRole('button',{name:'全身参考预审',exact:true}).click();
  await page.getByText('临时预审未齐备',{exact:true}).waitFor();
  await page.getByRole('button',{name:'返回人物卡编辑',exact:true}).click();
  assert.deepEqual(await records(['cards','assets','jobs','templates','creations'].map(table=>({table}))),beforeReview);
  report.cases.cardIdentity={cardId:saved.id,primaryBefore:source,primaryAfter:other,sourceIds:after.sourceIds,referenceAssetIds:after.referenceAssetIds,
    versions:after.versions,bodyReview:'缺图未齐备，关闭后五表相同',jobs:beforeReview[2].length};
}
