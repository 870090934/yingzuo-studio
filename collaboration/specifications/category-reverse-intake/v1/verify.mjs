import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
const read=async name=>JSON.parse(await readFile(new URL(name,import.meta.url),'utf8'));
const config=await read('processors.json'), req=await read('request.schema.json'), budget=await read('budget.schema.json');
const matrix=await read('acceptance.json'), art=await read('professional/templates.json'), assets=await read('assets/contract.json');
const ids=['white','sketch','wardrobe','hair','makeup','pose','scene','prop','lighting','composition'];
assert.deepEqual(config.processors.map(p=>p.categoryId),ids);
assert.deepEqual(art.processors.map(p=>p.categoryId),ids); assert.deepEqual(assets.parentCategoryIds,ids);
assert.equal(art.baseline,config.baseline);assert.equal(assets.baseline,config.baseline);
for(const [i,p] of config.processors.entries()){
 assert.equal(p.result,'validated-image');assert.equal(p.hostJobKind,i<2?ids[i]:null);
 assert.equal(p.sourceCount,1);assert.equal(p.outputCount,1);assert.equal(p.mayAutoApply,false);
 assert.equal(art.processors[i].outputMode,'image');
}
assert.equal(config.overall.independent,true);assert.equal(config.overall.hostJobKind,'reverse');
assert.deepEqual(Object.keys(assets.actions).sort(),[...config.operations.accept.dispositions].sort());
const ops=new Map(req.oneOf.filter(x=>x.properties.op.const).map(x=>[x.properties.op.const,x]));
assert.deepEqual(ops.get('query-operation').required,['op','operationId']);
assert.ok(ops.get('preview').required.includes('includeOverallPrompt'));
assert.deepEqual(ops.get('read-provenance').properties.segment.enum,['originalInstruction','sentPrompt','returnedDescription']);
assert.equal(budget.properties.initialCalls.const,1);
for(const next of Object.values(config.attemptStates))for(const state of next)assert.ok(Object.hasOwn(config.attemptStates,state));
assert.deepEqual(config.attemptStates.pendingCheck.slice().sort(),['awaitingReview','cancelled','failed','running']);
assert.equal(config.operations.queryOperation.maySubmit,false);assert.equal(config.operations.retryOne.siblingSubmissions,0);
assert.equal(new Set(matrix.map(x=>x.id)).size,matrix.length);assert.equal(new Set(matrix.map(x=>x.area)).size,8);
assert.ok(matrix.every(x=>x.status==='NOT_RUN_PRODUCT'));
const mapping={'src/background/jobs.ts':['async prepare(','async reconcile(','private async runReverse(','output-${j.id}-${output.key}'],'src/background/index.ts':["case 'job.prepare'","case 'professionalReverse.apply'","case 'parameters.save'"],'src/shared/professional-reverse.ts':['function parseProfessionalResult('],'src/shared/prompt-budget.ts':['function measureShotBudget(']};
for(const [file,symbols] of Object.entries(mapping)){
 const blob=execFileSync('git',['show',config.baseline+':'+file],{encoding:'utf8'});
 for(const s of symbols)assert.ok(blob.includes(s),file+': '+s);
}
console.log(JSON.stringify({baseline:config.baseline,imageCategories:ids.length,wholePrompt:1,matrix:matrix.length,mappedFiles:Object.keys(mapping).length,scope:'specification consistency only'}));
