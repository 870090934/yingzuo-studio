import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {validateRequest} from '../native/protocol.ts';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {generationEnvelope} from '../src/shared/generation-envelope';
import {EVOLINK_MODELS,DEFAULT_EVOLINK,evolinkInput,evolinkPromptCodePoints} from '../src/shared/evolink';
import {measureShotBudget,measureText,type BudgetImage} from '../src/shared/prompt-budget';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {Store} from '../src/background/store';
import {inspectFrozenBudget} from '../src/background/prompt-budget';
import {generationPrompt,makeSnapshot} from '../src/shared/domain';
import {newStoryboard,storyboardPresets} from '../src/shared/storyboard-presets';
import type {Snapshot,CharacterCard,NativeJob} from '../src/shared/types';

const base:Snapshot={mode:'prompt',ratio:'3:4',count:1,batch:'variants',prompt:'人物',variables:{},preserve:[]};
const roles:BudgetImage[]=[{assetId:'source',role:'source',actualByteLengthOrUnknown:3},{assetId:'face',role:'identity',actualByteLengthOrUnknown:5}];
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const png=new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAAECAIAAADETxJQAAAAEElEQVR4nGPQSNkCQQx4WQAlpw8BJ4RCdQAAAABJRU5ErkJggg==','base64')],{type:'image/png'});
const card:CharacterCard={id:'card',name:'测试',description:'历史描述',sourceIds:['face'],mainSourceId:'face',referenceAssetIds:['face'],
 versions:[{id:'version1',assetId:'face',createdAt:1,confirmed:true}],activeVersionId:'version1',tags:[],createdAt:1,updatedAt:1};
function setup(){
 const db=new Store('budget-test-'+crypto.randomUUID());
 const uploads:Blob[]=[],submits:Parameters<JobBridge['submit']>[]=[],queries:string[]=[];
 const bridge:JobBridge={async upload(blob){uploads.push(blob);return digest('fixture')},async download(){return png},async cancel(){throw Error('unused')},
  async submit(...req){submits.push(req);throw Error('断开，结果未知')},async query(id){queries.push(id);return {id,kind:'generate',state:'failed',stage:'已核对原任务',createdAt:1} as NativeJob}};
 return {db,uploads,submits,queries,manager:new JobManager(db,bridge,async()=>structuredClone(DEFAULT_PREFS),bridge,bridge)};
}
async function waitFor(fn:()=>Promise<boolean>){for(let i=0;i<350;i++){if(await fn())return;await new Promise(r=>setTimeout(r,12))}throw Error('任务超时')}
test('PB01 counts text at each measured layer and distinguishes the actual web attempt marker',async()=>{
 const text='A中e\u0301😀';
 assert.deepEqual(measureText(text),{utf16CodeUnits:6,unicodeCodePoints:5,utf8Bytes:11});
 for(const provider of ['chatgpt','codex','evolink'] as const){
  const s={...base,provider};
  const a=await measureShotBudget(s,text,roles,0,'actual-original-id'),b=await measureShotBudget(s,text,roles);
  assert.equal(b.report.provisional,provider==='chatgpt');
  assert.equal(a.report.provisional,false);assert.equal(a.report.promptDigest,digest(generationEnvelope(provider,text,roles,s.ratio,'actual-original-id')));
  assert.deepEqual(a.report.measured,measureText(a.envelope));
  assert.deepEqual(a.report.stages.find(l=>l.stage==='compiled-prompt')!.measured,measureText(text));
  assert.deepEqual(a.report.orderedImages.map(i=>i.role),['source','identity']);
 }
});
test('PB02 model wrappers, native input and local image limits agree with the original validators',async()=>{
 for(const model of EVOLINK_MODELS){
  const options={...DEFAULT_EVOLINK,model:model.id};
  const s={...base,provider:'evolink' as const,evolink:options};
  const pad=evolinkPromptCodePoints(model.id)-[...generationEnvelope('evolink','',roles,s.ratio)].length;
  const at=await measureShotBudget(s,'A'.repeat(pad),roles),over=await measureShotBudget(s,'A'.repeat(pad+1),roles);
  assert.equal(at.report.outcome,'within-local-limits');assert.doesNotThrow(()=>evolinkInput(at.envelope,s.ratio,['a','b'],options));
  assert(over.report.violations.some(v=>v.unit==='unicodeCodePoints'&&v.actual===v.max+1));
  assert.throws(()=>evolinkInput(over.envelope,s.ratio,['a','b'],options));
  const images=Array.from({length:model.maxImages},(_,i)=>({...roles[i%2],actualByteLengthOrUnknown:model.maxImageBytes}));
  assert.equal((await measureShotBudget(s,'图',images)).report.outcome,'within-local-limits');
  const extra=[...images,{...roles[0],actualByteLengthOrUnknown:model.maxImageBytes+1}];
  const violations=(await measureShotBudget(s,'图',extra)).report.violations;
  assert(violations.some(v=>v.unit==='imageBytes'&&v.ordinal===extra.length&&v.actual===v.max+1));
  assert(violations.some(v=>v.unit==='images'&&v.actual===v.max+1));
  assert.throws(()=>evolinkInput('图',s.ratio,extra.map(i=>i.assetId),options));
 }
 const s={...base,provider:'evolink' as const,evolink:{...DEFAULT_EVOLINK,model:'gpt-image-2' as const}},wrap=generationEnvelope('evolink','',roles,s.ratio);
 const bytes=60000-Buffer.byteLength(wrap);const cjk='字'.repeat(Math.floor(bytes/3))+'a'.repeat(bytes%3);
 const exact=await measureShotBudget(s,cjk,roles),over=await measureShotBudget(s,cjk+'a',roles);
 assert.equal(exact.report.measured.utf8Bytes,60000);assert.equal(exact.report.outcome,'within-local-limits');
 assert.doesNotThrow(()=>evolinkInput(exact.envelope,s.ratio,['a','b'],s.evolink));
 assert(over.report.violations.some(v=>v.unit==='utf8Bytes'&&v.actual===60001));assert.throws(()=>evolinkInput(over.envelope,s.ratio,['a','b'],s.evolink));
 for(const n of [32768,32769]){
  const prompt='x'.repeat(n),r=(await measureShotBudget(base,prompt,[])).report;
  const validate=()=>validateRequest({id:'r',op:'submit',jobId:crypto.randomUUID(),kind:'generate',prompt,images:[],ratio:'3:4'});
  if(n===32768){assert.doesNotThrow(validate);assert.equal(r.outcome,'within-local-limits')}
  else{assert.throws(validate);assert(r.violations.some(v=>v.stage==='native-request'&&v.actual===32769))}
 }
});
test('PB03 nine actual storyboard shots, old identity, edit and ordinary single photo use their own frozen inputs',async()=>{
 const {db,manager}=setup();
 try{
  await db.put('cards',card);
  for(const id of ['source','face'])await db.put('images',{id,blob:png,thumb:png});
  const board=newStoryboard(storyboardPresets.find(s=>s.id==='pink-room-9'));
  board.brief.ratioLocked=false;board.shots[2].ratio='4:3';board.shots[2].omit=['source'];
  const req={kind:'generate',characterId:card.id,mode:'reference',provider:'codex',batch:'series',storyboard:board,sourceId:'source',
   inputs:{source:true,recipe:true,identity:true,decompose:false,white:false},prompt:'手写事实'} as const;
  const rows=await manager.previewBudget(req);
  assert.equal(rows.length,9);assert.equal(new Set(rows.map(x=>x.promptDigest)).size,9);
  assert.deepEqual(rows.map(x=>x.shotId),board.shots.map(s=>s.id));
  assert.equal(rows[2].ratio,'4:3');assert.deepEqual(rows[2].orderedImages.map(i=>i.role),['identity']);
  assert.deepEqual(rows[1].orderedImages.map(i=>i.role),['source','identity']);
  assert.equal(rows[1].orderedImages[1].actualByteLengthOrUnknown,png.size);
  const single={...req,storyboard:undefined,batch:'variants' as const,count:1};
  assert.equal((await manager.previewBudget(single)).length,1);
  const snapshot=makeSnapshot(single,[card],[],DEFAULT_PREFS,[]);delete snapshot.omitCardDescription;
  for(const frozen of [snapshot,{...snapshot,operation:'edit' as const,modifications:'调整亮度'}]){
   const original=JSON.stringify(frozen);
   const r=await inspectFrozenBudget(db,frozen);
   assert.equal(r.promptDigest,digest(generationEnvelope('codex',generationPrompt(frozen),r.orderedImages,frozen.ratio)));
   assert.equal(JSON.stringify(frozen),original);assert.equal((await db.get('cards','card'))!.activeVersionId,'version1');
  }
  assert.equal((await db.all('jobs')).length,0);
 }finally{await db.close()}
});
test('PB02 before first upload and PB04 confirmed wording is preserved through an unknown original job',async()=>{
 const {db,manager,uploads,submits,queries}=setup();
 const facts='已确认 f/2.8。贴纸避开脸、手和识别性衣装。第二镜仍保留折扇。手写原文保留。';
 try{
  await db.put('images',{id:'source',blob:png,thumb:png});
  const req={kind:'generate',mode:'reference',sourceId:'source',provider:'evolink',ratio:'3:4',evolink:{...DEFAULT_EVOLINK,model:'doubao-seedream-4.5'},prompt:facts} as const;
  const long={...req,prompt:facts+'x'.repeat(2100)};
  const [p]=await manager.previewBudget(long);assert.equal(p.outcome,'overflow');
  const [bad]=await manager.create(long);await waitFor(async()=>(await db.get('jobs',bad.id))?.status==='failed');
  assert.equal(uploads.length,0);assert.equal(submits.length,0);assert.equal((await db.get('jobs',bad.id))!.snapshot.prompt,long.prompt);
  const [estimate]=await manager.previewBudget(req);assert.equal(estimate.outcome,'within-local-limits');
  const [accepted]=await manager.create(req);await waitFor(async()=>(await db.get('jobs',accepted.id))?.status==='interrupted');
  assert.equal(uploads.length,1);assert.equal(submits.length,1);assert(submits[0][2].includes(facts));
  const saved=(await db.get('jobs',accepted.id))!;assert.equal(digest(saved.effectivePrompt!),estimate.promptDigest);
  await manager.reconcile(accepted.id);assert.deepEqual(queries,[saved.nativeId]);assert.equal(submits.length,1);
 }finally{await db.close()}
});
