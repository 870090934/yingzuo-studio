import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [dir,out]=process.argv.slice(2);
if(!dir||!out) throw Error('Usage: node summarize.mjs capture-directory result.json');
const digest=v=>createHash('sha256').update(v).digest('hex');
const logs={};
for(const rel of ['face-raw.json','face.log','pose/capture.json','pose.log','story/offline-browser-report.json','story.log','build.log']){
 const raw=await readFile(join(dir,rel));
 logs[rel]={bytes:raw.length,sha256:digest(raw)};
}
const get=async f=>JSON.parse(await readFile(join(dir,f),'utf8'));
const {captures,browser}=await get('face-raw.json');
const pose=await get('pose/capture.json'),story=await get('story/offline-browser-report.json');
assert.equal(browser,pose.browser);
assert.equal(browser,story.browser);
const reverse=captures['legacy-reverse'],edit=captures['local-single-base'][0],child=captures['a03-frozen-parent'][0];
const parent=captures['a03-identity-only'][0],base=captures['workbench-existing-card'][0];
for(const result of [reverse,edit,child,parent,base]){
 assert.equal(result.job.status,'done');
 assert.equal(result.captured.jobId,result.job.nativeId||result.job.nativeReverseId);
}
assert.equal(reverse.captured.kind,'reverse');
assert.deepEqual(reverse.captured.images.map(i=>i.role),['source']);
assert.equal(reverse.job.reversePrompt,'隔离反推合成配方');
assert.deepEqual(edit.captured.images,[{key:base.captured.outputKey,role:'source'}]);
assert.match(edit.captured.prompt,/轻微收窄鼻翼外缘/);
assert.equal(edit.creation.parentId,base.creation.id);
assert.equal(child.creation.parentId,parent.creation.id);
assert.deepEqual(child.creation.snapshot.identity,parent.creation.snapshot.identity);
assert.deepEqual(child.captured.images,parent.captured.images);
assert.deepEqual(pose.capture.optionIds,['PE_SOURCE_WHITE','PE_GAZE_LENS']);
assert.equal(pose.capture.referenceCount,2);
assert.equal(story.creations,3);
assert.deepEqual(story.previewed,[9,6]);
function project({job,creation,captured}){
 return {jobId:job.id,originalId:captured.jobId,status:job.status,op:captured.op,kind:captured.kind,ratio:captured.ratio,
   images:captured.images,promptSha256:digest(captured.prompt),reversePrompt:job.reversePrompt,assetId:creation?.assetId,
   parentCreation:creation?.parentId,actualReferences:creation?.actualReferenceIds,identityCardId:creation?.snapshot.identity?.cardId,
   resultAssetIds:job.resultIds};
}
await writeFile(out,JSON.stringify({browser,source:'Original Chromium extension plus synthetic native peer',base:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
 inputs:logs,reverse:project(reverse),whiteThenGenerate:pose.capture,edit:{baseCreationId:base.creation.id,baseImageHash:base.captured.outputKey,...project(edit)},
 continue:{parentCreationId:parent.creation.id,parentImages:parent.captured.images,parentIdentityCardId:parent.creation.snapshot.identity.cardId,...project(child)},
 storyboardUi:story,faceAssertions:Object.keys(captures),poseAssertions:pose.cases},null,2)+'\n');
