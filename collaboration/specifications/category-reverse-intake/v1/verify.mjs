import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
const read = async file => JSON.parse(await readFile(new URL(file, import.meta.url), 'utf8'));
const config = await read('processors.json');
const matrix = await read('acceptance.json');
const ids = ['white','sketch','wardrobe','hair','makeup','pose','scene','prop','lighting','composition'];
assert.deepEqual(config.processors.map(row => row.categoryId), ids);
for (const [i,p] of config.processors.entries()) {
  assert.equal(p.hostJobKind,i<2?ids[i]:null);
  assert.equal(p.result,i<2?'validated-image':'category-observations.v1');
  assert.equal(p.sourceCount,1); assert.equal(p.outputCount,1); assert.equal(p.mayAutoApply,false);
}
const graph=config.attemptStates;
for(const [state,allowed] of Object.entries(graph)){
  for(const target of allowed) assert.ok(Object.hasOwn(graph,target),state+' → '+target);
}
assert.deepEqual(graph.pendingCheck.slice().sort(),['awaitingReview','cancelled','failed','running']);
for(const terminal of ['accepted','dismissed','failed','cancelled'])assert.deepEqual(graph[terminal],[]);
assert.equal(config.operations.check.maySubmit,false); assert.equal(config.operations.retryOne.siblingSubmissions,0);
assert.equal(config.operations.start.externalCallsBeforeCommit,0);
assert.equal(new Set(matrix.map(x=>x.id)).size,matrix.length);
assert.equal(new Set(matrix.map(x=>x.area)).size,8);
assert.ok(matrix.every(x=>x.status==='NOT_RUN_PRODUCT'));
const mapping={
  'src/background/jobs.ts':['async prepare(','async reconcile(','private async runReverse(','output-${j.id}-${output.key}'],
  'src/background/index.ts':["case 'job.prepare'","case 'professionalReverse.apply'","case 'parameters.save'"],
  'src/shared/professional-reverse.ts':['function parseProfessionalResult('],
  'src/shared/prompt-budget.ts':['function measureShotBudget('],
};
for(const [file,symbols] of Object.entries(mapping)){
  const source=execFileSync('git',['show',config.baseline+':'+file],{encoding:'utf8'});
  for(const symbol of symbols)assert.ok(source.includes(symbol),file+': '+symbol);
}
console.log(JSON.stringify({baseline:config.baseline,processors:ids.length,matrix:matrix.length,mappedFiles:Object.keys(mapping).length,scope:'specification consistency only'}));
