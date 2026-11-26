import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {generationPrompt,makeSnapshot,makeStoryboardSnapshots,snapshotReferences,checkedPrompt} from '../../../../src/shared/domain.ts';
import {DEFAULT_TEMPLATES,DEFAULT_PREFS} from '../../../../src/shared/defaults.ts';
import {generationEnvelope} from '../../../../src/shared/generation-envelope.ts';
import {EVOLINK_MODELS,evolinkInput,evolinkOptions} from '../../../../src/shared/evolink.ts';
import {builtinLibraries} from '../../../../src/shared/parameter-catalog.ts';
import {preview} from '../../../../src/shared/configurator.ts';
import {newStoryboard,storyboardPresets} from '../../../../src/shared/storyboard-presets.ts';
import {EvolinkService} from '../../../../native/evolink.ts';
import {LocalStore} from '../../../../native/storage.ts';

const base='3a055f6a107a3521d0fa33ff3f2b60f87009fa1d';
const hash=s=>createHash('sha256').update(s).digest('hex');
const measure=s=>({utf16:s.length,codePoints:Array.from(s).length,utf8:Buffer.byteLength(s),graphemes:[...new Intl.Segmenter('zh',{granularity:'grapheme'}).segment(s)].length,modelTokens:null,sha256:hash(s)});
const opts=id=>evolinkOptions({model:id,resolution:'2K'});
const oldModel='doubao-seedream-4.5',newModel='doubao-seedream-5.5';
const frame=(body,roles=[],provider='evolink',ratio='3:4')=>generationEnvelope(provider,body,roles,ratio,'pb-attempt-0001');
function check(text,model=newModel,refs=[],ratio='3:4'){
 try {const payload=evolinkInput(text,ratio,refs,opts(model));assert.equal(payload.prompt,text);assert.equal(payload.size,ratio);return 'accepted_locally';}
 catch(error){if(!(error instanceof Error)||!/(长度限制|参考图)/.test(error.message))throw error;return error.message;}
}
const card={id:'pb-card',name:'合成人物',tags:[],description:'合成旧卡描述：紫色眼线',sourceIds:['pb-face'],mainSourceId:'pb-face',referenceAssetIds:['pb-face'],versions:[],createdAt:1,updatedAt:1};
const basic={kind:'generate',mode:'prompt',provider:'evolink',ratio:'3:4',inputs:{identity:false,recipe:true,source:false,white:false,decompose:false}};
const snap=(prompt,over={})=>makeSnapshot({...basic,prompt,...over},[card],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
const out={baseline:base,cases:{},boundaries:[],localProfiles:EVOLINK_MODELS};
const cases=out.cases;
const hand='只在北墙投影，保持右袖双层袖口。';
for(const [id,prompt] of Object.entries({
 PB01:'室内柔光，墙面暗红。'.repeat(560),PB02:'A narrow rim light on the left shoulder. '.repeat(131),
 PB03:('35mm lens. '+hand+' ').repeat(173),PB04:'📷e\u0301👩🏽‍🎨🇨🇳'
})){
 const frozen=snap(prompt),body=generationPrompt(frozen);
 assert.ok(body.includes(prompt.trimEnd()));assert.equal(frozen.prompt,prompt);
 cases[id]={original:measure(prompt),body:measure(body),channels:Object.fromEntries(['evolink','chatgpt','codex'].map(p=>{
  const final=frame(body,[],p);assert.ok(final.includes(body));return [p,{...measure(final),local:p==='evolink'?check(final):'UNKNOWN'}];
 }))};
}
assert.equal(cases.PB04.original.graphemes,4);
assert.ok(cases.PB04.original.codePoints<cases.PB04.original.utf16);
assert.ok(cases.PB04.original.utf16<cases.PB04.original.utf8);

// Only an exact, compiler-owned duplicate with the same provenance is eligible.
const optional={text:'边缘有微弱轮廓光。',owner:'lighting',option:'pb-light',revision:2,shot:'s1',target:'north-wall',role:'description',immutable:false};
const parts=[optional,{...optional},{...optional,target:'hair'},{...optional,immutable:true,role:'user'},{...optional,role:'ref#1'},{...optional,role:'ref#2'},{...optional,revision:3}];
const original=JSON.stringify(parts),seen=new Set(),diff=[];
const kept=parts.filter((p,i)=>{
 const key=JSON.stringify([p.owner,p.option,p.revision,p.shot,p.target,p.role,p.text]);
 if(p.immutable||p.role!=='description')return true;
 if(seen.has(key)){diff.push({index:i,before:p,after:null,reason:'同来源、版本、镜号、目标、用途及正文逐字相同'});return false;}
 seen.add(key);return true;
});
assert.deepEqual(kept,parts.filter((_,i)=>i!==1));assert.equal(JSON.stringify(parts),original);
cases.PB05={original:measure(parts.map(p=>p.text).join('\n')),candidate:measure(kept.map(p=>p.text).join('\n')),diff,status:'requires_user_review'};

const lib=builtinLibraries.camera_variation,choice={selections:{focal_length:['F10'],shot_size:['S05']},custom_values:{}};
const full=preview(lib,choice,false),short=preview(lib,choice,true);
assert.notEqual(full.text,short.text);assert.deepEqual(full.codes,short.codes);assert.ok(full.codes.includes('F10'));
const ownerDiff=lib.variables.flatMap(v=>v.options.filter(o=>full.codes.includes(o.id)).map(o=>({variable:v.id,id:o.id,before:o.prompt,after:o.short_prompt||o.prompt})));
cases.PB06={owner:lib.library_id,version:lib.version,full:full.text,short:short.text,ownerDiff,
 measurements:[full,short].map(r=>measure(frame(generationPrompt(snap(hand,{inputs:{...basic.inputs,parameters:[{id:lib.library_id,name:lib.name,text:r.text}]}}))))),status:'requires_user_review'};
const pair=snap(hand,{characterId:card.id,sourceId:'pb-sample',inputs:{...basic.inputs,identity:true,source:true},preserveFrom:{identity:['人物'],reference:['构图']}});
const legacy=structuredClone(pair);delete legacy.omitCardDescription;
const refs=snapshotReferences(pair),roles=refs.map(id=>({role:id==='pb-face'?'identity':'source'}));
assert.deepEqual(refs,['pb-sample','pb-face']);assert.deepEqual(snapshotReferences(legacy),refs);
const rendered=[pair,legacy].map(f=>frame(generationPrompt(f),roles));
assert.ok(!rendered[0].includes(card.description)&&rendered[1].includes(card.description));
for(const s of rendered){for(const term of [hand,'构图','第1张：画面','第2张：人物身份'])assert.ok(s.includes(term));}
cases.PB07={selected:refs,preserve:pair.preserveFrom,protectedText:hand,current:rendered[0],legacy:rendered[1],digests:rendered.map(hash)};
cases.PB08=EVOLINK_MODELS.map(m=>{
 const refs=Array.from({length:m.maxImages+1},(_,i)=>'https://fixture.invalid/'+i),saved=[...refs];
 const encoded=frame('保留逐图用途',refs.map(()=>({role:'source'})));
 const atLimit=refs.slice(0,m.maxImages);
 assert.equal(check(frame('保留逐图用途',atLimit.map(()=>({role:'source'}))),m.id,atLimit),'accepted_locally');
 const reason=check(encoded,m.id,refs);assert.match(reason,/最多接收/);assert.deepEqual(refs,saved);
 return {id:m.id,selected:refs.length,maxImages:m.maxImages,maxImageBytes:m.maxImageBytes,reason};
});

const plan=newStoryboard(storyboardPresets.find(p=>p.id==='pink-room-9'));plan.id='pb-series';
plan.shots.forEach((s,i)=>{s.id='pb-shot-'+(i+1);});plan.shots[2].omit=['source'];plan.brief.ratioLocked=false;plan.shots[2].ratio='4:3';
const shots=makeStoryboardSnapshots({...basic,characterId:card.id,sourceId:'pb-sample',inputs:{...basic.inputs,identity:true,source:true,recipe:false},batch:'series',storyboard:plan},[card],[],DEFAULT_PREFS,[]);
cases.PB09=shots.map(s=>{
 const refs=snapshotReferences(s),body=generationPrompt(s),text=frame(body,refs.map(id=>({role:id==='pb-face'?'identity':'source'})),'evolink',s.ratio);
 assert.ok(text.includes(s.storyboard.shot.purpose));assert.ok(text.includes('W01'));
 const urls=refs.map(id=>'https://fixture.invalid/'+id);
 return {shot:s.storyboard.shot.id,ratio:s.ratio,refs,purpose:s.storyboard.shot.purpose,body:measure(body),final:measure(text),local:check(text,newModel,urls,s.ratio)};
});
assert.equal(new Set(cases.PB09.map(s=>s.final.sha256)).size,9);assert.equal(shots[2].ratio,'4:3');assert.deepEqual(cases.PB09[2].refs,['pb-face']);
const mandatory=hand.repeat(200),frozen=snap(mandatory),before=JSON.stringify(frozen),longBody=generationPrompt(frozen),wire=frame(longBody);
assert.ok(wire.includes(mandatory));const failed=check(wire,oldModel);assert.match(failed,/长度限制/);
cases.PB10={protected:measure(mandatory),final:measure(wire),reason:failed,status:'essential_over_budget',candidate:null};
assert.equal(check(wire,newModel),'accepted_locally');assert.equal(JSON.stringify(frozen),before);
cases.PB11={old:{model:oldModel,local:failed},new:{model:newModel,local:check(wire),providerTokens:null},frozenText:hash(wire),originalRecipe:hash(frozen.prompt),newPreviewRequired:true};

// Equality and +1 at both active EvoLink text limits, after adding two attachment instructions.
const overhead=frame('',roles);
for(const [model,unit,cap,pad] of [[oldModel,'codePoints',2000,'A'],[newModel,'codePoints',32000,'B'],[newModel,'utf8',60000,'灯']]){
 const target=cap-measure(overhead)[unit],n=Math.floor(target/measure(pad)[unit]);
 const exact=pad.repeat(n)+'x'.repeat(target-n*measure(pad)[unit]);
 const final=frame(exact,roles),over=frame(exact+'x',roles);
 assert.equal(measure(final)[unit],cap);assert.equal(check(final,model),'accepted_locally');
 assert.equal(check(exact+'x',model),'accepted_locally');assert.match(check(over,model),/长度限制/);
 out.boundaries.push({model,unit,cap,body:measure(exact),withRoles:measure(final),overByOne:measure(over),bodyAloneWouldPass:true});
}
assert.doesNotThrow(()=>checkedPrompt('📷'.repeat(16384)));assert.throws(()=>checkedPrompt('📷'.repeat(16384)+'x'),/超过/);

// This CLI double is the only outbound boundary. Both jobs are reopened from temporary local storage.
async function receipt(unknown){
 const dir=await mkdtemp(path.join(os.tmpdir(),'yz-pb-synthetic-'));const store=new LocalStore(dir);
 const calls=[];let payloadDigest;const cli={run:async(args)=>{
  if(args[0]==='generate'){
   const actual=JSON.parse(await readFile(args[args.indexOf('--input-file')+1],'utf8'));
   assert.equal(actual.prompt,frame(hand));assert.equal(actual.size,'3:4');
   assert.equal(args[args.indexOf('--model')+1],newModel);payloadDigest=hash(actual.prompt);
  }
  calls.push(args[0]);if(args[0]==='generate')return {ok:false,error:{code:unknown?'outcome_unknown':'invalid_parameters',message:unknown?'mock missing response':'mock provider rejection',details:unknown?{quote_id:'pb-q',submission_state:'outcome_unknown'}:{charged:'no',submission_state:'not_submitted'}}};
  assert.equal(args[0],'tasks');return {ok:true,task_id:'pb-original',quote_id:'pb-q',status:'processing'};
 }};
 const provider=()=>new EvolinkService(store,cli,async()=>{throw Error('Unexpected HTTP');});
 const req={jobId:unknown?'17000000-0000-4000-8000-000000000001':'17000000-0000-4000-8000-000000000002',kind:'generate',prompt:hand,ratio:'3:4',images:[],options:opts(newModel)};
 let service=provider();try{
  await store.init();await service.initialize();await service.submit(req);
  const expected=unknown?'interrupted':'failed';
  for(let i=0;i<250&&(await service.query(req.jobId)).state!==expected;i++)await new Promise(r=>setTimeout(r,10));
  const first=await service.query(req.jobId);assert.equal(first.state,expected);await service.shutdown();
  service=provider();await service.initialize();const restored=await service.query(req.jobId);assert.equal(restored.state,expected);
  await service.submit(req);if(unknown){await service.query(req.jobId,true);for(let i=0;i<250&&!(await service.query(req.jobId)).evolinkReceipt?.taskId;i++)await new Promise(r=>setTimeout(r,10));}
  const after=await service.query(req.jobId);if(unknown)assert.equal(after.evolinkReceipt?.taskId,'pb-original');
  const submissions=calls.filter(c=>c==='generate').length;assert.equal(submissions,1);assert.ok(payloadDigest);
  assert.equal(calls.includes('tasks'),unknown);
  return {state:first.state,afterRestart:restored.state,reconciled:after.evolinkReceipt?.taskId??null,submissions,queriedOriginal:calls.includes('tasks'),payloadDigest};
 }finally{await service.shutdown();await rm(dir,{force:true,recursive:true});}
}
cases.PB12={explicitRejection:await receipt(false),unknown:await receipt(true),transport:'injected local CLI double'};
assert.equal(Object.keys(cases).length,12);
const file=new URL('./evidence.json',import.meta.url),evidence=JSON.stringify(out,null,2)+'\n';
if(process.argv.includes('--write'))await writeFile(file,evidence);else assert.deepEqual(JSON.parse(await readFile(file,'utf8')),out);
console.log('PB01–PB12 passed; 9 separate shots; 3 envelope edges; sha256 '+hash(evidence));
