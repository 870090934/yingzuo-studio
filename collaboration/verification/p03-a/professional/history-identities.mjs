import {createHash} from 'node:crypto';
import {makeFixtures} from '../../p06-s2/scope/s2-fixtures.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const stores = ['templates','jobs','assets','creations','meta','cards'];

export async function verify(runtime) {
  const {rpc,assert,report,records,okay,page} = runtime;
  const {source,other,fixtureRows} = await makeFixtures(runtime);
  const template = (await okay('state')).templates.find(t => t.kind === 'reverse' && !t.deletedAt);
  const original = {id:template.id,name:'原作业冻结名',version:template.version,instruction:'原样保存的合成配方'};
  const section = [{label:'边界',value:'细线遮挡背景'}, {label:'光影',value:'右侧柔和'}];
  const job = (id,sourceId,extra={}) => ({
    id,groupId:'synthetic-history',kind:'reverse',status:'done',stage:'done',index:0,createdAt:10,updatedAt:12,resultIds:[],
    snapshot:{mode:'reference',sourceId,variables:{},preserve:[],ratio:'3:4',count:1},
    reversePrompt:'同文不代表同号',...extra
  });
  const structured = job('pro-structured',source,{analysis:{sections:section,variant:'只改视线'}});
  structured.snapshot.reverseTemplate = original;
  const professional = job('pro-out-of-scope',source);
  professional.snapshot.reverseMode = 'professional';
  const oldProfessional = job('pro-frozen-profile',source);
  oldProfessional.snapshot.professionalReverse = {profileRevision:'synthetic'};
  const children = [
    {childId:'pro-overall',categoryId:'overall',outputSetId:'overall-set',attempts:[{
      callId:'original-call',attemptId:'original-attempt',track:'text',state:'succeeded',outputId:'original-output'
    }]},
    {childId:'pro-wardrobe',categoryId:'wardrobe',outputSetId:'wardrobe-set',attempts:[]}
  ];
  const batch = {batchId:'pro-confirmed',sourceAssetId:source,createdAt:10,children};
  const history = id => rpc('categoryReverse.request',{request:{op:'history',sourceAssetId:id}});
  await fixtureRows([
    ...[job('pro-flat',source),structured,job('pro-other',other),professional,oldProfessional].map(value=>({table:'jobs',value})),
    {table:'meta',value:{id:'categoryReverse:v1:batch:'+batch.batchId,value:{batch,frozen:{}}}}
  ]);
  await page.reload();
  await page.getByRole('button',{name:'分类反推',exact:true}).first().click();
  const panel=page.getByRole('dialog',{name:'分类反推',exact:true});
  await panel.getByRole('button',{name:'从资产库选择',exact:true}).click();
  await page.getByRole('dialog',{name:'选择分类反推来源'}).locator('[data-source-id="'+source+'"]').click();
  await panel.getByRole('button',{name:'提示词结果',exact:true}).click();
  const picker=panel.getByRole('combobox',{name:'已有反推记录'});
  await picker.waitFor();
  const tables = () => records(stores.map(table=>({table})));
  const before = digest(await tables());
  const current = await history(source);
  assert.equal(current.ok,true,current.error);
  assert.deepEqual(current.data.jobs.map(j=>j.jobId).sort(),['pro-flat','pro-structured']);
  const flat = current.data.jobs.find(j=>j.jobId==='pro-flat');
  const detail = current.data.jobs.find(j=>j.jobId==='pro-structured');
  assert.equal(flat.text,detail.text);
  assert.deepEqual(flat.sections,[]);
  assert.equal(flat.variant,undefined);
  assert.equal(flat.recipe,undefined);
  assert.equal(detail.recipe.name,original.name);
  assert.equal(detail.recipe.revision,original.version);
  assert.deepEqual(detail.sections,section);
  assert.equal(detail.variant,'只改视线');
  await picker.selectOption(flat.jobId);
  assert.equal(await panel.getByText('原任务画面结构',{exact:true}).count(),0);
  await picker.selectOption(detail.jobId);
  await panel.getByText('原任务画面结构',{exact:true}).click();
  await panel.getByText('细线遮挡背景',{exact:false}).waitFor();
  assert.deepEqual(await picker.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value).sort()),['pro-flat','pro-structured']);
  assert.equal(current.data.batches.length,1);
  assert.equal(current.data.batches[0].batchId,batch.batchId);
  const [overall,clothing] = current.data.batches[0].children;
  assert.equal(overall.categoryId,'overall');
  assert.equal(overall.outputSetId,'overall-set');
  assert.equal(overall.attempts[0].attemptId,'original-attempt');
  assert.equal(overall.attempts[0].outputId,'original-output');
  assert.equal(overall.attempts[0].charged??null,null);
  assert.equal(clothing.categoryId,'wardrobe');
  assert.deepEqual(clothing.attempts,[]);
  const different = await history(other);
  assert.equal(different.ok,true,different.error);
  assert.deepEqual(different.data.jobs.map(j=>j.jobId),['pro-other']);
  assert.deepEqual(different.data.batches,[]);
  const missing = await history('pro-source-absent');
  assert.equal(missing.ok,false);
  assert.deepEqual((await history(source)).data,current.data);
  assert.equal(digest(await tables()),before);
  report.cases.history={passed:true,jobIds:current.data.jobs.map(j=>j.jobId),fieldsInOriginalOrder:detail.sections,
    originalRecipe:detail.recipe,unknownRecipe:!flat.recipe,unknownVariant:!flat.variant,
    batchId:batch.batchId,overall,clothing,foreignSourceJobs:different.data.jobs.map(j=>j.jobId),
    identities:{ordinaryJob:flat.jobId,professionalJobsExcluded:[professional.id,oldProfessional.id],
      vikoSectionsBelongToJob:detail.jobId,categoryOverallOutput:overall.attempts[0].outputId},
    missingSourceRejected:missing.error,unchangedTables:stores};
}
