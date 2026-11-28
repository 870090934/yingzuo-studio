import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [repo,out]=process.argv.slice(2);
const root=resolve(repo);
createRequire(join(root,'package.json'))('fake-indexeddb/auto');
const load=p=>import(pathToFileURL(join(root,p)).href);
const {Store}=await load('src/background/store.ts');
const {LookDraft}=await load('src/background/look-draft.ts');
const {readCategoryTargets,discoverCategoryTargets,applyCategoryFields}=await load('src/background/category-reverse-actions-targets.ts');
const {workspaceParameterLibraries:libs}=await load('src/shared/parameter-catalog.ts');
const {makeProfessionalProfile,matchProfessionalObservation}=await load('src/shared/professional-reverse.ts');
const db=new Store('p03c-professional-'+crypto.randomUUID());
const memory={draft:{sourceId:'synthetic-source',prompt:'手写原配方',inputs:{identity:false,source:false,recipe:true,white:false,decompose:false}}};
await db.seed();
const work=new LookDraft(db,{get:async keys=>Object.fromEntries((Array.isArray(keys)?keys:[keys]).map(k=>[k,memory[k]])),set:async v=>Object.assign(memory,v)});
await work.start();
const ledger=await work.current();
const spec={
 makeup:['makeup_styling','makeup','brow eye_shadow eyeliner lashes blush contour lip_color lip_finish face_art'],
 hair:['makeup_styling','hair','hair_form hair_part hair_texture hair_color'],
 composition:['camera_variation','composition_camera','shot_size height tilt composition depth_of_field'],
 lighting:['lighting','lighting','CR SD SR BG EL']
};
function output(categoryId,observations){
 return {outputId:'out-'+categoryId,outputSetId:'fixture-set',track:'text',outputRevision:1,sourceId:'synthetic-source',
   sourceRevision:1,categoryId,callId:'call',attemptId:'attempt',text:'保留观测原文',observations};
}
function observed(group,libraryId,variableId,value){
 return {id:'o1',group,certainty:'observed',target:'图中选区',evidence:'单张合成参照的可见特征',
  interpretation:'核对专业字段',candidate:{libraryId,variableId,value}};
}
const inventory=[],negatives={};
try{
 for(const [category,[owner,group,fields]] of Object.entries(spec)){
  const lib=libs[owner];
  const profile=makeProfessionalProfile([],{[owner]:lib});
  for(const key of fields.split(' ')){
   const v=lib.variables.find(v=>v.id===key);
   assert.ok(v,owner+'/'+key);
   const options=[];
   for(const o of v.options){
    const sample=output(category,[observed(group,owner,key,o.name)]);
    const target=await readCategoryTargets(work,sample,ledger);
    const found=discoverCategoryTargets(target).parameterTargets.flatMap(t=>t.keys).find(k=>k.key===key);
    if(found)assert.equal(found.optionId,o.id);
    let state=found?(found.locked?'protected':'matched'):'observation-only',reason=found?.reason;
    if(!found){
     const classified=matchProfessionalObservation(sample.observations[0],profile,{[owner]:lib});
     reason=classified.status!=='matched'?classified.reason:v.parent_variable?'上级字段决定有效性':
      v.selection_type!=='single'?'当前字段需要多选或自定义选择':v.scope&&v.scope!=='global'?'需要指定非全局作用域':'未被当前宿主列入采用目标';
    }
    if(found&&!found.locked){
     try{
      const block=applyCategoryFields(target.parameter,new Map([[key,[o.id]]]));
      assert.equal(block.id,owner);assert.ok(block.optionIds.includes(o.id));
      state='compiled';
     }catch(e){if(e.code==='ERR_ASSERTION')throw e;state='compile-blocked';reason=e.message;}
    }
    options.push({optionId:o.id,name:o.name,state,...(reason?{reason}:{})});
   }
   inventory.push({category,owner,ownerVersion:lib.version,field:key,label:v.name,type:v.selection_type,
    scope:v.scope??'global',parent:v.parent_variable??null,options});
  }
  const v=lib.variables.find(v=>v.id===fields.split(' ')[0]);
  for(const [name,obs] of Object.entries({
   unknown:observed(group,owner,v.id,'夹具未注册选项'),
   unconfirmed:{...observed(group,owner,v.id,v.options[0].name),certainty:'unknown'},
   crossOwner:observed(group,owner==='lighting'?'makeup_styling':'lighting',v.id,v.options[0].name),
   conflicting:[observed(group,owner,v.id,v.options[0].name),{...observed(group,owner,v.id,v.options[1].name),id:'o2'}]
  })){
   const rows=Array.isArray(obs)?obs:[obs];
   const t=await readCategoryTargets(work,output(category,rows),ledger);
   assert.equal(discoverCategoryTargets(t).parameterTargets.flatMap(t=>t.keys).length,0);
   negatives[category+'/'+name]='no-adoptable-key';
  }
 }
 for(const id of ['white','sketch','wardrobe','pose','scene','prop']){
  const t=await readCategoryTargets(work,output(id,[observed('makeup','makeup_styling','eyeliner','深棕柔化眼线')]),ledger);
  assert.deepEqual(discoverCategoryTargets(t).parameterTargets,[]);
  negatives[id]='text-only-no-parameter-target';
 }
 assert.deepEqual(await work.current(),ledger);
 await writeFile(out,JSON.stringify({fields:inventory.length,options:inventory.reduce((n,r)=>n+r.options.length,0),inventory,negatives,ledgerUnchanged:true},null,2)+'\n');
}finally{db.close();}
