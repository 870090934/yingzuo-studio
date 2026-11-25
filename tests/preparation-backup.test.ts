import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {zipSync,unzipSync,strFromU8,strToU8} from 'fflate';
import {Store} from '../src/background/store';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {exportBackup,readBackup,importBackup} from '../src/background/backup';
import {snapshotReferences} from '../src/shared/domain';
const snapshot={mode:'reference' as const,ratio:'auto' as const,count:1,batch:'variants' as const,prompt:'',sourceId:'source',initialSourceId:'source',variables:{},preserve:[]};
async function fixture(){const db=new Store('prep-backup-'+crypto.randomUUID());await db.seed();for(const id of ['source','white'])await db.saveAsset({id,kind:'source',name:id,mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob([id]),thumb:new Blob(['thumb'])});await db.put('jobs',{id:'prep',groupId:'group',kind:'white',status:'done',stage:'done',snapshot:{...snapshot,preparation:{kind:'white',instruction:'frozen white',version:2,referencePolicy:'source-only'}},index:0,createdAt:1,updatedAt:1,resultIds:['white']});await db.put('jobs',{id:'final',groupId:'group',kind:'generate',status:'failed',stage:'stopped',snapshot:{...snapshot,inputs:{source:false,recipe:false,identity:false,decompose:false,white:true,whiteId:'white'}},index:0,createdAt:2,updatedAt:2,resultIds:[],dependencies:[{kind:'white',jobId:'prep'}],dependenciesResolved:true});return db;}
test('an existing library receives one optional body template and keeps user edits or deletions on restart',async()=>{
 const db=new Store('old-library-'+crypto.randomUUID());
 try{
  await db.put('meta',{id:'seeded',value:true});
  await Promise.all([db.seed(),db.seed()]);
  const body=(await db.get('templates','body-natural'))!;
  assert.equal(body.kind,'body');assert.equal(body.isDefault,false);
  await db.put('templates',{...body,instruction:'个人版本',deletedAt:1});
  await db.seed();
  assert.equal((await db.get('templates',body.id))!.instruction,'个人版本');
  assert.equal((await db.get('templates',body.id))!.deletedAt,1);
 }finally{await db.close();}
});
test('copy import remaps derived assets and durable dependency job IDs together',async()=>{
 const db=await fixture();try{const bytes=await exportBackup(db,DEFAULT_PREFS);await importBackup(db,bytes,'copy');const finals=(await db.all('jobs')).filter(j=>j.kind==='generate'),copy=finals.find(j=>j.id!=='final')!;assert.notEqual(copy.dependencies![0].jobId,'prep');assert.notEqual(copy.snapshot.inputs!.whiteId,'white');const prep=(await db.get('jobs',copy.dependencies![0].jobId))!;assert.equal(prep.resultIds[0],copy.snapshot.inputs!.whiteId);assert.deepEqual(snapshotReferences(copy.snapshot),[prep.resultIds[0]]);assert.equal(copy.snapshot.sourceId,prep.snapshot.sourceId);}finally{await db.close();}
});
test('copy import restores the selected generation recipe, frozen text and extra prompt',async()=>{
 const db=await fixture();
 try{
  const recipe={...DEFAULT_TEMPLATES[0],id:'saved-scene',kind:'generation' as const,name:'海边全套',instruction:'修改后的配方',isDefault:false,version:2};
  await db.put('templates',recipe);
  const final=(await db.get('jobs','final'))!;
  const body=(await db.get('templates','body-natural'))!;
  const inputs={...final.snapshot.inputs!,bodyTemplateId:body.id,recipe:true,generationRecipeId:recipe.id,useExtraPrompt:true};
  await db.put('jobs',{...final,snapshot:{...final.snapshot,inputs,bodyTemplate:{id:body.id,name:body.name,version:1,instruction:'提交时的身材'},prompt:'提交时的完整配方',generationRecipe:{id:recipe.id,name:recipe.name,version:1},generationExtraPrompt:'提交时的补充'}});
  const settings={...DEFAULT_PREFS,generationExtraPrompt:'当前的补充',quick:{...DEFAULT_PREFS.quick,inputs}};
  const bytes=await exportBackup(db,settings);
  const {prefs}=await importBackup(db,bytes,'copy');
  const copied=(await db.all('jobs')).find(j=>j.kind==='generate'&&j.id!==final.id)!.snapshot;
  assert.notEqual(copied.bodyTemplate!.id,body.id);assert.equal(copied.bodyTemplate!.instruction,'提交时的身材');
  assert.equal(copied.inputs!.bodyTemplateId,copied.bodyTemplate!.id);assert.equal(prefs.quick.inputs!.bodyTemplateId,copied.bodyTemplate!.id);
  const newId=copied.generationRecipe!.id;
  assert.notEqual(newId,recipe.id);
  assert.equal(copied.inputs!.generationRecipeId,newId);
  assert.equal(prefs.quick.inputs!.generationRecipeId,newId);
  assert.equal((await db.get('templates',newId))!.instruction,recipe.instruction);
  assert.equal(copied.generationRecipe!.version,1);
  assert.equal(copied.prompt,'提交时的完整配方');
  assert.equal(copied.generationExtraPrompt,'提交时的补充');
  assert.equal(prefs.generationExtraPrompt,'当前的补充');
  assert.equal(prefs.quick.inputs!.useExtraPrompt,true);
 }finally{await db.close();}
});
test('keep import refuses to bind an incoming final to a different existing preparation with the same ID',async()=>{
 const db=await fixture();try{const bytes=await exportBackup(db,DEFAULT_PREFS);const prep=(await db.get('jobs','prep'))!;await db.put('jobs',{...prep,snapshot:{...prep.snapshot,preparation:{...prep.snapshot.preparation!,instruction:'different frozen instruction'}}});await db.write([{table:'jobs',id:'final'}]);await assert.rejects(()=>importBackup(db,bytes,'keep'),/依赖.*冲突|任务.*冲突/);assert.equal(await db.get('jobs','final'),undefined);}finally{await db.close();}
});
for(const issue of ['asset','dependency','duplicate','kind','cycle'] as const)test(`backup rejects invalid preparation ${issue} references before import`,async()=>{
 const db=await fixture();try{const files=unzipSync(await exportBackup(db,DEFAULT_PREFS));const manifest=JSON.parse(strFromU8(files['manifest.json']));const final=manifest.jobs.find((j:any)=>j.id==='final');if(issue==='asset')final.snapshot.inputs.whiteId='missing';if(issue==='dependency')final.dependencies[0].jobId='missing';if(issue==='duplicate')final.dependencies.push({...final.dependencies[0]});if(issue==='kind')final.dependencies[0].kind='decompose';if(issue==='cycle')final.dependencies[0].jobId='final';files['manifest.json']=strToU8(JSON.stringify(manifest));await assert.rejects(()=>readBackup(zipSync(files)),/引用|依赖|加工/);}finally{await db.close();}
});
