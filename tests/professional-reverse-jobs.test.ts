import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {zipSync,unzipSync,strFromU8,strToU8} from 'fflate';
import {Store} from '../src/background/store';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {exportBackup,readBackup,importBackup} from '../src/background/backup';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {makeSnapshot,reversePrompt,jobFingerprint,snapshotReferences} from '../src/shared/domain';
import {webPrompt} from '../src/shared/web-task';
import {preparationPlan} from '../src/shared/preparation-snapshot';
import type {CreateRequest,Job,NativeJob,Provider} from '../src/shared/types';

const raw=JSON.stringify({schemaVersion:2,imageType:'单人摄影',prompt:'独立配方',observations:[{
 id:'o1',group:'composition_camera',target:'全图',evidence:'腰部以上入画',interpretation:'可见半身构图',certainty:'observed',candidate:null
}]});
const req:CreateRequest={kind:'reverse',sourceId:'source',reverseMode:'professional'};
async function environment(provider:Provider='codex'){
 const db=new Store('professional-reverse-'+crypto.randomUUID());
 await db.seed();
 await db.saveAsset({id:'source',kind:'source',name:'主图',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',
  blob:new Blob(['main']),thumb:new Blob(['thumb'])});
 const p=structuredClone(DEFAULT_PREFS);p.quick.reverseProvider=provider;p.quick.reverseTemplateId='never-include';
 const submissions:Parameters<JobBridge['submit']>[]=[],uploads:string[]=[];
 const channel={state:'done' as NativeJob['state'],raw,error:'',interruptSubmit:false};
 const bridge:JobBridge={
  async upload(blob){uploads.push(await blob.text());return 'main-hash';},
  async submit(...args){submissions.push(args);if(channel.interruptSubmit)throw Error('port disconnected');return reply();},
  async query(){return reply();},async cancel(){return reply();},async download(){throw Error('unexpected download');}
 };
 function reply():NativeJob{return {id:'same',kind:'reverse',state:channel.state,stage:'模拟回执',createdAt:1,text:channel.raw,error:channel.error};}
 const unused:JobBridge={...bridge,async submit(){throw Error('wrong channel');}};
 const manager=new JobManager(db,provider==='codex'?bridge:unused,async()=>p,provider==='chatgpt'?bridge:unused,provider==='evolink'?bridge:unused);
 return {db,manager,channel,submissions,uploads,p};
}
async function settled(db:Store,id:string,status:Job['status']){
 for(let i=0;i<300;i++){const job=await db.get('jobs',id);if(job?.status===status)return job;await new Promise(r=>setTimeout(r,10));}
 assert.fail('expected '+status+', received '+JSON.stringify(await db.get('jobs',id)));
}

test('existing custom reverse exact prompt and fingerprint stay byte-identical',()=>{
 const t={...DEFAULT_TEMPLATES.find(t=>t.id==='reverse-photo')!,id:'user-template',name:'固定模板',instruction:'只写{{风格}}。',variables:[{key:'风格',required:true,defaultValue:'胶片'}]};
 const p=structuredClone(DEFAULT_PREFS);p.quick.reverseTemplateId=t.id;p.quick.variables={'风格':'电影'};
 const plain=makeSnapshot({kind:'reverse',sourceId:'source'},[],[t],p,[]);
 const digest=(text:string)=>createHash('sha256').update(text).digest('hex');
 assert.equal(digest(reversePrompt(plain)),'f29daf57a6d81a8beb9eb2b9b56b9b23183853b7282e4fb415a390805a6f57ab');
 assert.equal(digest(jobFingerprint('reverse',plain)),'0a8cfb03e9f8ee2eb2752bc6b098951acd4d49fde07238edc01a974a58524f40');
 const prof=makeSnapshot(req,[],[{...t,instruction:'{{未知}}'}],p,[]);
 assert.notEqual(jobFingerprint('reverse',prof),jobFingerprint('reverse',plain));
 assert.equal(prof.reverseTemplate,undefined);assert.deepEqual(prof.variables,{});
 assert.deepEqual(snapshotReferences(prof),['source']);
 assert.match(webPrompt({id:'123',kind:'reverse',ratio:'auto',prompt:reversePrompt(prof)}),/仅返回本次要求的专业参数 JSON/);
 assert.throws(()=>preparationPlan(req,['reverse'],true,[],[],p,[]),/独立/);
 for(const kind of ['quick','generate'] as const)assert.throws(()=>makeSnapshot({...req,kind},[],[],p,[]),/独立/);
});

for(const provider of ['codex','chatgpt','evolink'] as const)test(provider+' independently analyzes only one main image and retains a separate result',async()=>{
 const {db,manager,submissions,uploads,p}=await environment(provider);
 try{
  const request:CreateRequest={...req,inputs:{identity:true,source:true,white:true,whiteId:'unused-white',recipe:true,decompose:true,extraSourceIds:['unused-extra']},
   characterId:'absent',count:5,reverseTemplateId:'unrelated',variables:{secret:'private variable'},modifications:'unrelated change',preserveFrom:{identity:['发型'],reference:['服装']}};
  const old=structuredClone(p);
  const [first,second]=await Promise.all([manager.create(request),manager.create(request)]);
  assert.equal(first[0].id,second[0].id);
  const job=await settled(db,first[0].id,'done');
  assert.equal(submissions.length,1);assert.equal(submissions[0][1],'reverse');assert.deepEqual(uploads,['main']);
  assert.deepEqual(submissions[0][3],[{role:'source',key:'main-hash'}]);
  assert.match(submissions[0][2],/专业参数反推/);assert.doesNotMatch(submissions[0][2],/private variable|unused-extra|unrelated change/);
  assert.equal(job.professionalRaw,raw);assert.equal(job.professionalResult?.prompt,'独立配方');assert.equal(job.reversePrompt,undefined);assert.equal(job.analysis,undefined);
  assert.equal(job.snapshot.count,1);assert.equal(job.snapshot.provider,provider);
  assert.equal((await db.all('creations')).length,0);assert.deepEqual(p,old);
 }finally{await db.close();}
});

test('malformed professional replies keep raw evidence and never become a paid fallback, a quick dependency or a legacy prompt',async()=>{
 const {db,manager,channel,submissions}=await environment('evolink');
 try{
  channel.raw=JSON.stringify({prompt:'old',sections:[{label:'画幅',value:'方图'}]});
  const [created]=await manager.create(req);const job=await settled(db,created.id,'failed');
  assert.equal(job.professionalRaw,channel.raw);assert.equal(job.professionalResult,undefined);assert.equal(job.reversePrompt,undefined);
  await manager.retry(job.id);await manager.switchProvider(job.id,'chatgpt');
  assert.equal(submissions.length,1);assert.equal((await db.all('jobs')).length,1);assert.equal((await db.all('jobs'))[0].status,'failed');
  await assert.rejects(manager.prepare(req,['reverse'],true),/独立/);
 }finally{await db.close();}
});

test('unknown professional attempt survives restart; repeated action and reconciliation reuse its original native job',async()=>{
 const {db,manager,channel,submissions}=await environment();
 try{
  channel.interruptSubmit=true;const [created]=await manager.create(req);
  const unknown=await settled(db,created.id,'interrupted');assert.ok(unknown.nativeReverseId);await manager.recover();
  const [duplicate]=await manager.create({...req,forceNew:true});assert.equal(duplicate.id,created.id);
  await assert.rejects(manager.retry(unknown.id),/核对/);
  await manager.reconcile(unknown.id);const finished=await settled(db,created.id,'done');
  assert.equal(finished.professionalRaw,raw);assert.equal(finished.nativeReverseId,unknown.nativeReverseId);
  assert.equal(finished.reversePrompt,undefined);assert.equal(submissions.length,1);
 }finally{await db.close();}
});

test('backup validates the independent profile/result together and restores alongside old jobs',async()=>{
 const {db,manager,p}=await environment();
 try{
  const [created]=await manager.create(req);const job=await settled(db,created.id,'done');
  const plain=makeSnapshot({kind:'reverse',sourceId:'source'},[],DEFAULT_TEMPLATES,p,[]);
  await db.put('jobs',{...job,id:'legacy',snapshot:plain,professionalRaw:undefined,professionalResult:undefined,reversePrompt:'原配方'});
  const bytes=await exportBackup(db,p);const copy=new Store('reverse-import-'+crypto.randomUUID());
  try{
   await importBackup(copy,bytes,'keep');const restored=await copy.get('jobs',created.id);
   assert.deepEqual(restored?.professionalResult,job.professionalResult);assert.deepEqual(restored?.snapshot.professionalReverse,job.snapshot.professionalReverse);
   assert.equal((await copy.get('jobs','legacy'))?.reversePrompt,'原配方');
  }finally{await copy.close();}
  for(const mutate of [(j:Job)=>{delete j.snapshot.professionalReverse;},(j:Job)=>{j.analysis={sections:[]};},
   (j:Job)=>{j.professionalResult!.prompt='tampered';},(j:Job)=>{j.snapshot.inputs={source:true,identity:false,decompose:false,white:false,recipe:false};}]){
   const files=unzipSync(bytes);const manifest=JSON.parse(strFromU8(files['manifest.json']));mutate(manifest.jobs.find((j:Job)=>j.id===job.id));files['manifest.json']=strToU8(JSON.stringify(manifest));
   await assert.rejects(readBackup(zipSync(files)),/专业反推/);
  }
 }finally{await db.close();}
});
