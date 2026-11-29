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
  async submit(...args){submissions.push(args);if(channel.interruptSubmit)throw Error('port disconnected');return reply(args[0]);},
  async query(id){return reply(id);},async cancel(id){return reply(id);},async download(){throw Error('unexpected download');}
 };
 function reply(id:string):NativeJob{return {id,kind:'reverse',state:channel.state,stage:'模拟回执',createdAt:1,text:channel.raw,error:channel.error};}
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
 assert.match(webPrompt({id:'123',kind:'reverse',ratio:'auto',reverseMode:prof.reverseMode,prompt:reversePrompt(prof)}),/仅返回本次要求的专业参数 JSON/);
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

test('card binding and preservation freeze locally; changing identity masks or card revision changes the fingerprint',async()=>{
 const {db,manager,p,submissions}=await environment();
 try{
  const card={id:'private-identity-id',name:'私有人物名',description:'绝不可附带的身份描述',tags:[],sourceIds:['source'],mainSourceId:'source',versions:[],createdAt:10,updatedAt:20};
  await db.put('cards',card);
  const selected={...req,characterId:card.id,preserveFrom:{identity:['发色'],reference:['服装']}};
  const [job]=await manager.create(selected);
  await settled(db,job.id,'done');
  const s=job.snapshot;
  assert.deepEqual(s.professionalSubject,{cardId:card.id,revision:20});
  assert.deepEqual(s.professionalReverse?.preserve,['发色']);assert.deepEqual(s.preserveFrom?.reference,['服装']);
  assert.doesNotMatch(submissions[0][2],/private-identity-id|私有人物名|绝不可附带/);assert.equal(submissions[0][3].length,1);
  const newer=makeSnapshot(selected,[{...card,updatedAt:21}],[],p,[]);
  const disabled=makeSnapshot({...selected,inputs:{source:true,identity:false,recipe:false,decompose:false,white:false}},[card],[],p,[]);
  assert.notEqual(jobFingerprint('reverse',newer),jobFingerprint('reverse',s));
  assert.equal(disabled.professionalSubject,undefined);assert.deepEqual(disabled.professionalReverse?.preserve,[]);
  const archive=await exportBackup(db,p);await importBackup(db,archive,'copy');
  const copy=(await db.all('jobs')).find(j=>j.id!==job.id)!;
  assert.notEqual(copy.snapshot.professionalSubject?.cardId,card.id);assert.equal(copy.snapshot.professionalSubject?.revision,20);
  assert.ok(await db.get('cards',copy.snapshot.professionalSubject!.cardId));
 }finally{await db.close();}
});

test('late result on cancellation is parsed by the frozen professional mode',async()=>{
 const {db,manager,p}=await environment();
 try{
  const j:Job={id:'cancel-receipt',kind:'reverse',groupId:'g',index:0,status:'interrupted',stage:'检查原任务',snapshot:makeSnapshot(req,[],[],p,[]),
   createdAt:1,updatedAt:1,resultIds:[],nativeReverseId:'original'};
  await db.put('jobs',j);await manager.cancel(j.id);
  const found=await db.get('jobs',j.id);
  assert.equal(found?.status,'done');assert.equal(found?.professionalResult?.prompt,'独立配方');assert.equal(found?.reversePrompt,undefined);
 }finally{await db.close();}
});

test('explicit switch after confirmed failure uses the original profile and exactly one submit on the new channel',async()=>{
 const {db,p}=await environment();
 try{
  const submitted:Parameters<JobBridge['submit']>[]=[],queries:string[]=[];
  function bridge(state:NativeJob['state']):JobBridge{
   const reply=(id:string):NativeJob=>({id,kind:'reverse',state,createdAt:1,text:raw,stage:'离线通道',error:state==='failed'?'已确认失败':undefined});
   return {async upload(){return 'main'},async download(){throw Error('unexpected');},async cancel(id){return reply(id);},
    async query(id){queries.push(id);return reply(id);},async submit(...args){submitted.push(args);return reply(args[0]);}};
  }
  const manager=new JobManager(db,bridge('failed'),async()=>p,bridge('done'));
  const [old]=await manager.create(req);const failed=await settled(db,old.id,'failed');assert.equal(submitted.length,1);
  const [next]=await manager.switchProvider(old.id,'chatgpt');const job=await settled(db,next.id,'done');
  assert.equal(submitted.length,2);assert.ok(queries.includes(failed.nativeReverseId!));
  assert.deepEqual(next.snapshot.professionalReverse,old.snapshot.professionalReverse);
  assert.equal(next.retryOf,old.id);assert.equal(submitted[1][6],'professional');assert.deepEqual(submitted[1][3],[{key:'main',role:'source'}]);
  assert.equal(job.professionalResult?.prompt,'独立配方');assert.equal(job.reversePrompt,undefined);
 }finally{await db.close();}
});
