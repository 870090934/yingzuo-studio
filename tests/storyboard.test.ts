import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/background/store';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {exportBackup,importBackup} from '../src/background/backup';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {generationPrompt,makeSnapshot,makeStoryboardSnapshots,snapshotReferences} from '../src/shared/domain';
import {emptyStoryboardShot,readStoryboardPlan} from '../src/shared/storyboard';
import {newStoryboard,storyboardPresets} from '../src/shared/storyboard-presets';
import type {CharacterCard,CreateRequest,NativeJob} from '../src/shared/types';

const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
Object.assign(globalThis,{
 createImageBitmap:async()=>({width:1,height:1,close(){}}),
 OffscreenCanvas:class {getContext(){return {drawImage(){}}}async convertToBlob(){return new Blob(['thumb'],{type:'image/webp'});}},
});
const prefs=structuredClone(DEFAULT_PREFS);
const card:CharacterCard={id:'card',name:'测试人物',tags:[],description:'人物身份夹具',sourceIds:['face','excluded'],mainSourceId:'face',referenceAssetIds:['face'],versions:[],createdAt:1,updatedAt:1};
const baseRequest:CreateRequest={kind:'generate',provider:'codex',mode:'prompt',batch:'series',characterId:card.id,
 prompt:'未勾选的历史配方标记',sourceId:'source',inputs:{source:true,identity:true,recipe:false,decompose:true,decomposeId:'board',white:false,whiteId:'excluded'}};
const preset=(id:string)=>newStoryboard(storyboardPresets.find(p=>p.id===id)!);
const plans=(req:CreateRequest)=>makeStoryboardSnapshots(req,[card],[],prefs,[]);
const until=async(check:()=>Promise<boolean>)=>{
 for(let i=0;i<400;i++){if(await check())return;await new Promise(r=>setTimeout(r,10));}
 throw Error('分镜任务未进入预期状态');
};
function nativeResult(id:string,state:NativeJob['state']):NativeJob{
 return {id,kind:'generate',state,createdAt:1,stage:state,...(state==='done'?{outputs:[{key:'result-'+id,mime:'image/png',size:PNG.length}]}:{})};
}

test('static plans support editable three, six, nine and custom counts while old variants retain their validation',()=>{
 for(const tool of storyboardPresets){
  const board=newStoryboard(tool);
  const shots=plans({...baseRequest,storyboard:board});
  assert.equal(shots.length,tool.shots.length);
  assert.equal(new Set(shots.map(s=>s.storyboard?.shot.id)).size,tool.shots.length);
 }
 const board=preset('pink-room-9');
 board.shots.push({...emptyStoryboardShot(),purpose:'边缘取景',camera:'门外隔着门框取景，人物被空间边缘包围。'});
 assert.equal(plans({...baseRequest,storyboard:board}).length,10);
 assert.throws(()=>makeSnapshot({...baseRequest,count:9},[card],[],prefs,[]),/1–6张/);
 assert.throws(()=>readStoryboardPlan({...board,shots:[board.shots[0],board.shots[0]]}),/编号重复/);
 const legacy=makeSnapshot({...baseRequest,count:3},[card],[],prefs,[]);
 assert.match(generationPrompt(legacy,legacy.prompt,1),/身体微侧/);
 const ordinary=makeSnapshot({...baseRequest,batch:'variants',count:1},[card],[],prefs,[]);
 assert.doesNotMatch(generationPrompt(ordinary),/本镜|组照第/);
});

test('stable shot IDs survive reordering, omitted facts disappear, and only allowed ratios and references freeze',()=>{
 const board=preset('pink-room-9');
 const [first,,third,,,,seventh,eighth]=board.shots;
 board.shots=[seventh,first,third,eighth];
 third.performance='这一镜独有的扶手接触标记';
 third.omit=['decompose','source'];
 const [effect,wide,seat,clean]=plans({...baseRequest,storyboard:board});
 assert.deepEqual([effect,wide,seat,clean].map(s=>s.storyboard?.shot.id),[seventh,first,third,eighth].map(s=>s.id));
 assert.deepEqual(snapshotReferences(seat),['face']);
 assert.deepEqual(snapshotReferences(effect),['source','board','face']);
 assert.match(generationPrompt(effect),/窗玻璃内侧出现一次轻弱的横向淡叠影/);
 assert.doesNotMatch(generationPrompt(clean),/淡叠影/);
 for(const snap of [effect,wide,seat,clean]){
  assert.equal(snap.ratio,'3:4');
  assert.match(generationPrompt(snap),/W01 巨窗位于北墙东段/);
  assert.doesNotMatch(generationPrompt(snap),/未勾选的历史配方标记|本张镜头方案/);
 }
 assert.match(generationPrompt(seat),/独有的扶手接触标记/);
 assert.doesNotMatch(generationPrompt(wide),/扶手接触标记|梦境裂缝/);
 assert.equal(plans({...baseRequest,storyboard:board,storyboardShotIds:[third.id]})[0].storyboard?.position,3);
 assert.throws(()=>plans({...baseRequest,storyboard:board,storyboardShotIds:['absent']}),/选择计划中的镜头/);
 third.exceptions.scene={mode:'omit'};
 assert.throws(()=>plans({...baseRequest,storyboard:board}),/锁定的场景与道具/);
 delete third.exceptions.scene;
 third.ratio='4:3';
 assert.throws(()=>plans({...baseRequest,storyboard:board}),/全组画幅已锁定/);
 board.brief.ratioLocked=false;
 assert.equal(plans({...baseRequest,storyboard:board})[2].ratio,'4:3');
 assert.throws(()=>plans({...baseRequest,inputs:{...baseRequest.inputs!,parameters:[
  {id:'camera_variation',name:'镜头',text:'以已采用镜头为准',ratio:'3:4'},
 ]},storyboard:board}),/与已采用的镜头画幅冲突/);
});

test('starting from a finished photo uses the original identity and only explicitly inherited professional settings',()=>{
 const req={...baseRequest,storyboard:preset('window-light-3')};
 const snap=plans(req)[0];
 snap.inputs!.parameters=[
  {id:'wardrobe_styling',name:'服装',text:'原作服装锚点'},
  {id:'makeup_styling',name:'妆造',text:'原作妆造锚点'},
 ];
 snap.inputs!.bodyTemplateId='old-body';
 snap.bodyTemplate={id:'old-body',version:4,name:'旧身材模板',instruction:'历史冻结的身体比例'};
 const creation={id:'parent',assetId:'parent-image',jobId:'parent-job',createdAt:1,snapshot:snap,prompt:'历史单镜专有构图',actualReferenceIds:['face'],continuationPrompt:'历史单镜专有构图'};
 const follow:CreateRequest={kind:'generate',operation:'create',batch:'series',mode:'reference',parentCreationId:creation.id,
  characterId:'another-card',storyboard:preset('tailoring-6'),inheritStoryboardParameters:true};
 const start=makeStoryboardSnapshots(follow,[],[],prefs,[creation]);
 assert.equal(start.length,6);
 for(const s of start){
  assert.equal(s.identity?.cardId,card.id);
  assert.deepEqual(snapshotReferences(s),['parent-image','face']);
  assert.match(generationPrompt(s),/原作服装锚点[\s\S]*原作妆造锚点/);
  assert.equal(s.bodyTemplate?.version,4);
  assert.match(generationPrompt(s),/历史冻结的身体比例/);
  assert.doesNotMatch(generationPrompt(s),/历史单镜专有构图/);
 }
 const [manual]=makeStoryboardSnapshots({...follow,inheritStoryboardParameters:false},[],[],prefs,[creation]);
 assert.doesNotMatch(generationPrompt(manual),/原作服装锚点|原作妆造锚点/);
 assert.equal(manual.bodyTemplate,undefined);
});

test('three room shots independently submit, save and recover a single unknown attempt without duplicating siblings',async()=>{
 const db=new Store('storyboard-'+crypto.randomUUID()),copy=new Store('storyboard-copy-'+crypto.randomUUID());
 await db.seed();
 for(const id of ['source','face','board','excluded'])await db.saveAsset({
  id,kind:'source',name:id,mime:'image/png',width:1,height:1,size:id.length,createdAt:1,favorite:false,tags:[],collection:'',
  blob:new Blob([id]),thumb:new Blob(['thumb']),
 });
 await db.put('cards',card);
 const submissions=new Map<string,Parameters<JobBridge['submit']>>();
 const cancellations:string[]=[];
 const queries:string[]=[];
 const attempts=new Map<string,NativeJob['state']>();
 const connection:JobBridge={
  upload:async blob=>blob.text(),
  submit:async(...args)=>{submissions.set(args[0],args);return nativeResult(args[0],'running');},
  query:async id=>{
   queries.push(id);
   const prompt=submissions.get(id)?.[2];
   return nativeResult(id,attempts.get(id)??(prompt?.includes('主视觉停顿')?'interrupted':'done'));
  },
  cancel:async id=>{cancellations.push(id);return nativeResult(id,'cancelled');},
  download:async()=>new Blob([PNG],{type:'image/png'}),
 };
 const jobs=new JobManager(db,connection,async()=>prefs);
 try{
  const board=preset('pink-room-9');
  const first=board.shots[0],seat=board.shots[2],window=board.shots[6];
  seat.omit=['source'];
  board.shots=[first,seat,window];
  const request={...baseRequest,storyboard:board};
  const preview=await jobs.storyboardPreview(request);
  const [submitted,repeated]=await Promise.all([jobs.create(request),jobs.create(request)]);
  assert.deepEqual(repeated.map(j=>j.id),submitted.map(j=>j.id));
  assert.equal(new Set(submitted.map(j=>j.groupId)).size,1);
  await until(async()=>(await db.all('jobs')).filter(j=>j.status==='done').length===2&&(await db.get('jobs',submitted[1].id))?.status==='interrupted');
  const waiting=(await db.get('jobs',submitted[1].id))!;
  const revised={...board,revision:2,shots:[window,{...seat,focus:'修改后的画面焦点'},first]};
  const [existing]=await jobs.create({...request,storyboard:revised,storyboardShotIds:[seat.id]});
  assert.equal(existing.id,waiting.id);
  for(const [index,created] of submitted.entries()){
   const saved=(await db.get('jobs',created.id))!,call=submissions.get(saved.nativeId!)!;
   assert.equal(call[1],'generate');
   assert.equal(call[2],preview[index].full);
   assert.equal(call[4],preview[index].ratio);
   assert.deepEqual(call[3],preview[index].referenceIds.map(id=>({key:id,role:id==='face'?'identity':'source'})));
  }
  attempts.set(waiting.nativeId!,'done');
  await jobs.reconcile(waiting.id);
  assert.deepEqual(cancellations,[]);
  assert.equal(queries.at(-1),waiting.nativeId);
  assert.equal(submissions.size,3);
  for(const job of submitted){
   const creation=(await db.all('creations')).find(c=>c.jobId===job.id)!;
   assert.equal(creation.snapshot.storyboard?.revision,1);
   assert.equal(creation.snapshot.storyboard?.shot.id,job.snapshot.storyboard?.shot.id);
   assert.doesNotMatch(creation.effectivePrompt!,/修改后的画面焦点/);
   assert.deepEqual(creation.actualReferenceIds,snapshotReferences(job.snapshot));
  }
  const bytes=await exportBackup(db,prefs);
  await importBackup(copy,bytes,'copy');
  assert.equal((await copy.all('creations')).length,3);
  assert.deepEqual(new Set((await copy.all('jobs')).map(j=>j.snapshot.storyboard?.shot.id)),new Set([first.id,seat.id,window.id]));
 }finally{await db.close();await copy.close();}
});

test('per-shot effect omission respects a locked series and applies after inheritance from a work',()=>{
 const board=preset('window-light-3');
 board.shots[1].omitAdoptedEffect=true;
 const block={id:'visual_effects',name:'视觉特效',text:'原作窗内薄雾'};
 const request={...baseRequest,storyboard:board,inputs:{...baseRequest.inputs!,parameters:[block]}};
 const shots=plans(request);
 assert.deepEqual(shots.map(s=>generationPrompt(s).includes(block.text)),[true,false,true]);
 const parent={id:'parent',assetId:'photo',jobId:'job',createdAt:1,snapshot:shots[0],prompt:'原作',actualReferenceIds:[]};
 const inherited=makeStoryboardSnapshots({...request,inputs:undefined,parentCreationId:parent.id,inheritStoryboardParameters:true},[card],[],prefs,[parent]);
 assert.deepEqual(inherited.map(s=>s.inputs?.parameters?.some(b=>b.id===block.id)??false),[true,false,true]);
 assert.deepEqual(parent.snapshot.inputs?.parameters,[block]);
 board.brief.facts.effect={text:'所有镜头沿用同一特效',locked:true};
 assert.throws(()=>plans(request),/不能取消全组已锁定的视觉特效/);
});
