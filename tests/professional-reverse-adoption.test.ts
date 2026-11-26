import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {Store} from '../src/background/store';
import {LookDraft} from '../src/background/look-draft';
import {ProfessionalReverseAdoption} from '../src/background/professional-reverse-adoption';
import {compileOwner} from '../src/background/look-owners';
import {makeProfessionalProfile,type ProfessionalObservation} from '../src/shared/professional-reverse';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {workspaceParameterLibraries as libraries} from '../src/shared/parameter-catalog';
import {initialConfig} from '../src/shared/configurator';
import type {Job,WorkbenchDraft} from '../src/shared/types';

function obs(id:string,group:ProfessionalObservation['group'],libraryId:string,variableId:string,optionId:string):ProfessionalObservation{
 const option=libraries[libraryId].variables.find(v=>v.id===variableId)!.options.find(o=>o.id===optionId)!;
 return {id,group,target:'主体',evidence:'合成样片上的可见证据',interpretation:option.name,certainty:'observed',candidate:{libraryId,variableId,value:option.name}};
}
const shot=obs('shot','composition_camera','camera_variation','shot_size','S10');
const eye=obs('eye','makeup','makeup_styling','eyeliner','MU_LINER_UP');
const hair=obs('hair','hair','makeup_styling','hair_form','HA_FORM_BOB');
const quality=obs('iq','image_quality','image_quality','saturation','SA02');
const color=obs('color','color','photographic_color','PC_C04_CHROMA','PC_C04_CHROMA_LOW');
const face:ProfessionalObservation={...eye,id:'face',group:'face_shape',candidate:null};
async function setup(observations=[shot,eye,hair,face]){
 const db=new Store('professional-fields-'+crypto.randomUUID()),prefs=structuredClone(DEFAULT_PREFS);
 prefs.quick.characterId='card';prefs.quick.preserveFrom={identity:['发型'],reference:[]};
 const camera=compileOwner({lib:libraries.camera_variation,locks:[]},{selections:{focal_length:['F10'],composition:['C01']},custom_values:{}},false).block;
 const draft:WorkbenchDraft={sourceId:'sample',prompt:'保留我的手写配方',promptSourceId:'sample',inputs:{...prefs.quick.inputs!,identity:true,extraSourceIds:['other'],parameters:[camera]}};
 const repo=new LookDraft(db,{get:async()=>structuredClone({prefs,draft,colorRevision:'initial'}),set:async()=>{throw Error('不应改动旧存储');}});
 const job:Job={id:'reverse',kind:'reverse',groupId:'group',status:'done',stage:'完成',index:1,createdAt:1,updatedAt:2,resultIds:[],
  snapshot:{sourceId:'sample',initialSourceId:'sample',reverseMode:'professional',professionalReverse:makeProfessionalProfile(['发型']),prompt:'',preserve:[],variables:{},mode:'reference',count:1,batch:'variants',ratio:'auto'},
  professionalResult:{schemaVersion:2,imageType:'单人摄影',prompt:'独立写作的反推正文',observations}};
 await db.put('jobs',job);
 await db.put('assets',{id:'sample',name:'合成样片',kind:'source',width:10,height:10,size:1,mime:'image/png',createdAt:1,favorite:false,tags:[],collection:''});
 await db.put('cards',{id:'card',name:'合成人物',createdAt:1,updatedAt:1,description:'',mainSourceId:'ref',sourceIds:['ref'],versions:[],tags:[]});
 const api=new ProfessionalReverseAdoption(repo);
 return {db,repo,api,draft,prefs,preview:(...selected:string[])=>api.preview({jobId:job.id,selected}),confirm:(token:string,...selected:string[])=>api.confirm({jobId:job.id,selected,token})};
}
async function lock(db:Store,owner:string,variables:string[]){
 const config={...initialConfig(libraries[owner]),lockedVariables:variables};
 await db.put('meta',{id:'parameter-library:'+owner,value:{id:owner,version:1,config}});
}
test('R08/09 preview is read-only; merge a real camera field and eyeliner without changing locked fields, identity, prompt or reference order',async()=>{
 const {db,repo,draft,preview,confirm}=await setup();
 await lock(db,'camera_variation',['focal_length','composition']);
 const result=await preview('shot','eye');
 assert.deepEqual(result.rows.map(r=>r.status),['ready','ready','blocked','observation']);
 assert.equal(result.rows[0].before,'未采用');assert.equal(result.rows[0].after,'中近景');
 assert.ok(result.token);assert.equal(await repo.current(),undefined);
 assert.deepEqual(await confirm(result.token,'eye','shot'),{saved:true});
 const saved=(await repo.current())!;
 assert.equal(saved.draft.prompt,draft.prompt);assert.deepEqual(saved.draft.inputs?.extraSourceIds,['other']);
 const blocks=saved.draft.inputs!.parameters!;
 assert.deepEqual([...blocks[0].optionIds!].sort(),['C01','F10','S10']);
 assert.deepEqual(blocks[1].optionIds,['MU_LINER_UP']);assert.match(blocks[1].text,/眼线/);
 assert.equal(saved.colorRevision,'initial');assert.equal((await db.get('cards','card'))!.updatedAt,1);
 await assert.rejects(()=>confirm(result.token,'eye','shot'),/重新核对/);
});
test('R10 and R16 refuse stale source, card version, changed draft or field locks; stale history still exposes observations',async()=>{
 for(const change of ['source','card','draft','lock']){
  const {repo,db,preview,confirm}=await setup();
  const ledger=await repo.start(),before=await preview('shot');assert.ok(before.token);
  if(change==='source')await repo.set({draft:{...ledger.draft,sourceId:'different'}});
  if(change==='card')await db.mutate('cards','card',c=>({...c!,updatedAt:2}));
  if(change==='draft')await repo.set({draft:{...ledger.draft,prompt:'当前编辑'}});
  if(change==='lock')await lock(db,'camera_variation',['shot_size']);
  await assert.rejects(()=>confirm(before.token,'shot'),/重新核对/);
  assert.ok(!(await repo.current())!.draft.inputs!.parameters![0].optionIds!.includes('S10'));
  const after=await preview('shot');
  if(change==='lock'||change==='source'){assert.equal(after.token,'');assert.equal(after.rows.length,4);}
 }
});
test('R18 simultaneous overlap is blocked; one explicit colour owner updates the colour revision and prevents duplicating its output',async()=>{
 const {preview,confirm,repo}=await setup([quality,color]);
 const both=await preview('iq','color');assert.deepEqual(both.rows.map(r=>r.status),['blocked','blocked']);assert.equal(both.token,'');
 const one=await preview('color');assert.ok(one.token,one.rows[1].reason);
 await confirm(one.token,'color');
 const s=(await repo.current())!;
 assert.notEqual(s.colorRevision,'initial');assert.ok(s.draft.inputs!.parameters!.at(-1)!.optionIds!.includes('PC_C04_CHROMA_LOW'));
 const later=await preview('iq');
 assert.equal(later.rows[0].status,'blocked');assert.equal(later.token,'');
});
test('opaque owner text requires its configurator, while an inactive identity preserves the historical readout and releases the current hair field',async()=>{
 const {repo,preview}=await setup();
 const s=await repo.start();
 await repo.set({draft:{...s.draft,inputs:{...s.draft.inputs!,identity:false,parameters:[{id:'camera_variation',name:libraries.camera_variation.name,text:'手动自定义镜头补充'}]}}});
 const p=await preview('hair');
 assert.equal(p.rows[0].status,'manual');assert.equal(p.rows[2].status,'ready');assert.ok(p.token);
});
test('a lock installed after confirm revalidation aborts the actual IndexedDB write',async()=>{
 const {repo,db,preview,confirm}=await setup();
 await repo.start();
 const p=await preview('shot');assert.ok(p.token);
 const original=repo.set.bind(repo);
 repo.set=async(patch,guards)=>{
  await lock(db,'camera_variation',['shot_size']);
  await original(patch,guards);
 };
 await assert.rejects(()=>confirm(p.token,'shot'),/变化/);
 assert.equal((await repo.current())!.revision,0);
});
test('creation-time explicit identity protections follow the same live card version; fields requiring contextual review still display their lock',async()=>{
 const dark=obs('dark','hair','makeup_styling','hair_color','HA_COLOR_DARK');
 const {db,repo,preview}=await setup([dark,eye]);
 const s=await repo.start();
 await repo.set({prefs:{...s.prefs,quick:{...s.prefs.quick,preserveFrom:{identity:[],reference:[]}}}});
 await db.mutate('jobs','reverse',j=>({...j!,snapshot:{...j!.snapshot,professionalSubject:{cardId:'card',revision:1},preserveFrom:{identity:['发色'],reference:[]}}}));
 const initial=await preview('dark');
 assert.equal(initial.rows[0].status,'blocked');assert.match(initial.rows[0].reason,/发色/);
 assert.equal(initial.rows[1].status,'ready');assert.equal(initial.rows[1].variableName,'眼线');
 await db.mutate('cards','card',c=>({...c!,updatedAt:2}));
 const revised=await preview();
 assert.notEqual(revised.rows[0].status,'blocked');
});
test('multi-person targets never apply a global hairstyle or skin change to an unspecified subject',async()=>{
 const {db,preview}=await setup([eye,face]);
 await db.mutate('jobs','reverse',j=>({...j!,professionalResult:{...j!.professionalResult!,observations:[eye,{...face,target:'人物B'}]}}));
 const p=await preview('eye');assert.equal(p.rows[0].status,'manual');assert.match(p.rows[0].reason,/多位/);
});
