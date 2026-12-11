import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {
  CATEGORY_GROUPS, categoryReversePreview, projectCategoryTrace,
  type CategoryPreviewInput, type CategoryTraceProjection,
} from '../src/shared/category-reverse-preview';

const base: CategoryPreviewInput = {
  source: {id: 'synthetic-image'}, categories: [], globalMode: 'image', overrides: {}, includeOverallPrompt: false,
};
const preview = (patch: Partial<CategoryPreviewInput>) => categoryReversePreview({...base, ...patch});

test('the runtime registry covers the fixed specification and also assigns depth maps to structure references', () => {
  const spec = JSON.parse(readFileSync(new URL('../collaboration/specifications/category-reverse-intake/v1/processors.json', import.meta.url),'utf8'));
  const actual=CATEGORY_GROUPS.flatMap(group => group.items.map(item => [group.label, item.id]));
  assert.deepEqual(actual.filter(([,id])=>id!=='depth'),
    spec.processors.map((item: {group:string;categoryId:string}) => [item.group,item.categoryId]));
  assert.deepEqual(actual.filter(([,id])=>id==='depth'),[['结构参考','depth']]);
});

test('all choices report the known path or missing adapter and never invent a price or call count', () => {
  for (const group of CATEGORY_GROUPS) for (const item of group.items) {
    for (const mode of ['text','image','both'] as const) {
      const result = preview({categories:[item.id],globalMode:mode});
      assert.equal(result.canDispatch,false);
      assert.equal(result.totalCost,null);
      assert.deepEqual(result.issues,[]);
      const [row] = result.rows;
      assert.deepEqual([row.id,row.mode,row.available,row.plannedCalls],[item.id,item.id==='depth'?'image':mode,false,null]);
      if (row.mode === 'both') assert.match(row.reason,/图文/);
      else if (row.mode === 'text') assert.match(row.reason,/提取/);
      else if (item.id === 'white' || item.id === 'sketch') assert.match(row.reason,/暂存/);
      else assert.match(row.reason,/出图通道/);
    }
  }
});

test('equal-valued explicit overrides survive global changes and deselection until actively cleared', () => {
  const overrides = Object.freeze({hair:'image',pose:'both'} as const);
  const input = {categories:['hair','white'],overrides};
  assert.equal(preview(input).rows[0].explicit,true);
  assert.deepEqual(preview({...input,globalMode:'text'}).rows.map(r => [r.id,r.mode,r.explicit]),
    [['hair','image',true],['white','text',false]]);
  assert.deepEqual(preview({...input,categories:['white']}).rows.map(r=>r.id),['white']);
  assert.equal(preview({...input,categories:['pose']}).rows[0].mode,'both');
  assert.equal(preview({...input,globalMode:'text',overrides:{pose:'both'}}).rows[0].mode,'text');
});

test('source, valid categories and actual overall recipe are independently required', () => {
  assert.equal(preview({source:undefined}).issues.length,2);
  assert.equal(preview({categories:['white','bogus','white']}).issues.length,2);
  assert.equal(preview({includeOverallPrompt:true}).issues.length,1);
  assert.equal(preview({includeOverallPrompt:true,recipe:{id:'r',name:'原完整方案',version:0}}).issues.length,1);
  for (const globalMode of ['text','image','both'] as const) {
    const r = preview({globalMode,categories:['sketch'],includeOverallPrompt:true,recipe:{id:'r',version:2,name:'原完整方案'}});
    assert.deepEqual(r.issues,[]);
    assert.deepEqual(r.rows.map(row=>[row.id,row.mode]),[['sketch',globalMode],['overall','text']]);
    assert.equal(r.canDispatch,false);
  }
});

const record: CategoryTraceProjection = {
  outputId:'out',outputRevision:2,attemptId:'attempt2',parts:{
    originalInstruction:{attemptId:'attempt2',status:'available',disclosed:{view:'可查看的原指令',copy:'允许复制的摘录'}},
    submittedPrompt:{attemptId:'attempt2',status:'unverifiable',disclosed:{view:'只能证明曾编译'}},
    returnedDescription:{attemptId:'attempt2',status:'not-returned'},
  }
};
test('view, copy and archive use only their own disclosures and never reconstruct missing text', () => {
  const initial=structuredClone(record);
  const view=projectCategoryTrace(record,'out',2,'view');
  assert.deepEqual(view.map(s=>s.status),['available','unverifiable','not-returned']);
  assert.deepEqual(view.map(s=>s.text),['可查看的原指令',undefined,undefined]);
  assert.equal(projectCategoryTrace(record,'out',2,'copy')[0].text,'允许复制的摘录');
  assert.ok(projectCategoryTrace(record,'out',2,'save-with-asset').every(s=>s.text===undefined));
  assert.ok(projectCategoryTrace(null,'out',2,'view').every(s=>s.status==='legacy-missing' && !s.text));
  assert.deepEqual(record,initial);
});
test('another output, stale revision or mixed attempt cannot disclose the original trace', () => {
  for (const [id,version] of [['other',2],['out',1]] as const)
    assert.ok(projectCategoryTrace(record,id,version,'view').every(s=>s.status==='restricted' && !s.text));
  const rebound = {...record,attemptId:'attempt3'};
  assert.ok(projectCategoryTrace(rebound,'out',2,'view').every(s=>s.status==='unverifiable' && !s.text));
});
