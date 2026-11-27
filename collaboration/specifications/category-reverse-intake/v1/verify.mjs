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
 assert.equal(p.result.image,'validated-image');assert.equal(p.result.text,'validated-category-description');
 assert.equal(p.imageJobKind,i<2?ids[i]:null);assert.equal(p.textJobKind,null);
 assert.equal(p.sourceCount,1);assert.equal(p.outputCount,'one per requested track');assert.equal(p.mayAutoApply,false);
 assert.deepEqual(Object.keys(art.processors[i].modes).sort(),['both','image','text']);
}
assert.equal(config.overall.independent,true);assert.equal(config.overall.hostJobKind,'reverse');
assert.deepEqual(Object.keys(assets.actions).sort(),[...config.operations.accept.dispositions].sort());
const ops=new Map(req.oneOf.filter(x=>x.properties.op.const).map(x=>[x.properties.op.const,x]));
assert.deepEqual(ops.get('query-operation').required,['op','operationId']);
assert.ok(ops.get('preview').required.includes('includeOverallPrompt'));
assert.deepEqual(ops.get('read-provenance').properties.segment.enum,['originalInstruction','submittedPrompt','returnedDescription']);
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
console.log(JSON.stringify({baseline:config.baseline,categories:ids.length,classificationModes:ids.length*3,wholePrompt:1,matrix:matrix.length,mappedFiles:Object.keys(mapping).length,scope:'specification consistency only'}));
const artContract=await read('professional/output-contract.json');
assert.deepEqual(artContract.hostFields.globalMode,config.modePolicy.globalMode);
assert.deepEqual(artContract.hostFields.traceKeys,assets.classifiedPromptTrace.segmentKinds);
for(const field of config.outputIdentity)assert.ok(assets.candidateRecordFields.result.includes(field)||field==='batchId');
const assetCases=await readFile(new URL('assets/acceptance.csv',import.meta.url),'utf8');
const caseIds=assetCases.trim().split(/\r?\n/).slice(1).map(line=>{
 assert.ok(line.endsWith(',NOT_RUN'));return line.split(',')[0];
});
assert.equal(new Set(caseIds).size,44);
for(const [script,evidence,tsx] of [
 ['offline-probe','offline-evidence',true],['viewer-probe','viewer-evidence',false],
 ['output-modes-probe','output-modes-evidence',false]
]){
 const {fileURLToPath}=await import('node:url');
 const path=fileURLToPath(new URL('professional/'+script+'.mjs',import.meta.url));
 const args=tsx?['--import','tsx',path]:[path];
 const capture=()=>execFileSync(process.execPath,args,{encoding:'utf8'});
 const first=capture();assert.equal(capture(),first,script+' replay changed');
 assert.deepEqual(JSON.parse(first),await read('professional/'+evidence+'.json'),script+' differs from fixed evidence');
}
console.log('Three professional probes replayed twice; outputs match fixed evidence. Asset criteria: '+caseIds.length+' pending product tests.');
