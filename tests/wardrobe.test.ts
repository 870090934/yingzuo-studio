import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {DraftStore} from '../src/background/draft';
import {exportBackup,importBackup} from '../src/background/backup';
import {JobManager,type JobBridge} from '../src/background/jobs';
import {Store} from '../src/background/store';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {blank,fromPreset,original,type Choice} from '../src/shared/configurator';
import {parameterBlocks} from '../src/shared/parameter-blocks';
import {
 changeWardrobeField,makeWardrobeBlock,mergeWardrobePreset,previewWardrobe,wardrobeEditorState,
 wardrobeLibrary,WARDROBE_ID,
} from '../src/shared/wardrobe';
import {validateRequest} from '../native/protocol';
import type {CreateRequest,WorkbenchDraft} from '../src/shared/types';
import suggestions from '../collaboration/specifications/portrait-specialist-modules/wardrobe-styling/look-suggestions.json';

const preset=(id:string)=>fromPreset(wardrobeLibrary.presets.find(p=>p.id==='WA_P_'+id)!);
const change=(choice:Choice,key:string,id?:string,locks:string[]=[],custom?:string)=>changeWardrobeField(
 choice,wardrobeLibrary.variables.find(v=>v.id==='wa_'+key)!,id?[id]:[],custom,locks);

test('wardrobe presets compile same selections for both modes, and reference options have no default outfit',()=>{
 assert.equal(wardrobeLibrary.library_id,WARDROBE_ID);
 assert.equal(previewWardrobe(blank()).text,'');
 assert.equal(suggestions.libraryId,wardrobeLibrary.library_id);
 assert.equal(suggestions.libraryVersion,wardrobeLibrary.version);
 for(const item of suggestions.suggestions){
  assert.ok(wardrobeLibrary.presets.some(p=>p.id===item.presetId),item.presetId);
  for(const choice of item.choices){
   const variable=wardrobeLibrary.variables.find(v=>v.id===choice.variableId);
   assert.ok(variable,choice.variableId);
   assert.ok(choice.optionIds.every(id=>variable.options.some(o=>o.id===id)),item.researchCoordinate);
  }
 }
 for(const p of wardrobeLibrary.presets){
  const full=previewWardrobe(p),short=previewWardrobe(p,true);
  assert.ok(full.text&&short.text,p.id);
  assert.deepEqual(full.codes,short.codes);
  assert.deepEqual(full.missing,[]);
  assert.deepEqual(short.missing,[]);
  assert.match(full.text,/只作用于指定衣件|仅作用于指定衣件/);
 }
 for(const compact of [false,true]){
  const result=previewWardrobe(preset('COS'),compact);
  assert.deepEqual(result.codes,['WA_REFERENCE_MATCH']);
  assert.doesNotMatch(result.text,/学生制服|燕尾|折叠扇/);
 }
});

test('one garment can change materials without changing its cut, colour or another layer',()=>{
 let current=preset('SATIN');
 current=change(current,'outer','WA_OUTER_SHAWL');
 current=change(current,'outer_fabric','WA_OUTER_FABRIC_PILE');
 current=change(current,'outer_color','WA_OUTER_COLOR_WHITE');
 current=change(current,'dress_fabric','WA_DRESS_FABRIC_VELVET');
 for(const compact of [false,true]){
  const text=previewWardrobe(current,compact).text;
  assert.match(text,/方领.*自然腰/);
  assert.match(text,/连体衣装固有色：.*墨绿色/);
  assert.match(text,/外搭固有色：.*中性白/);
  assert.match(text,/外搭面料：.*(?:长绒束|长毛仿皮草)/);
  assert.match(text,/双层白珍珠项链/);
  assert.doesNotMatch(text,/柔垂缎面|连续亮带/);
 }
 const without=change(current,'outer','WA_OUTER_NONE');
 assert.deepEqual(without.selections.wa_dress,current.selections.wa_dress);
 assert.deepEqual(without.selections.wa_neck,current.selections.wa_neck);
 assert.doesNotMatch(previewWardrobe(without).text,/披肩|中性白|长绒/);
 assert.match(previewWardrobe(without).text,/省去外搭衣层/);
 const partial=change(change(blank(),'dress',original),'dress_fabric','WA_DRESS_FABRIC_SATIN');
 assert.match(previewWardrobe(partial).text,/连体衣装款式：沿用原设定/);
 assert.doesNotMatch(previewWardrobe(partial).text,/方领|斜裁/);
});

test('locks survive preset changes and keep incompatible or hidden fields from leaking',()=>{
 const dress=preset('SATIN'),locks=['wa_dress_color'];
 const withinSlot=mergeWardrobePreset(dress,preset('BIAS'),locks);
 assert.deepEqual(withinSlot.selections.wa_dress_color,['WA_DRESS_COLOR_EMERALD']);
 assert.deepEqual(withinSlot.selections.wa_dress,['WA_DRESS_BIAS']);
 const betweenSlots=mergeWardrobePreset(dress,preset('CITY'),locks);
 assert.deepEqual(betweenSlots.selections.wa_dress,['WA_DRESS_NIPPED']);
 assert.equal(betweenSlots.selections.wa_top,undefined);
 assert.equal(betweenSlots.selections.wa_bottom_color,undefined);
 assert.throws(()=>change(dress,'top','WA_TOP_SHIRT',locks),/先解锁/);
 const replaces=change(dress,'top','WA_TOP_SHIRT');
 assert.equal(replaces.selections.wa_dress,undefined);
 assert.equal(replaces.selections.wa_dress_color,undefined);
 assert.throws(()=>change(preset('DARK'),'dress','WA_DRESS_BIAS',['wa_dress_trim']),/解锁/);
 assert.doesNotMatch(previewWardrobe(change(preset('DARK'),'dress','WA_DRESS_BIAS')).text,/双层袖口/);
});

test('wardrobe adoption data validates draft CAS and round trips without recompiling historical text',async()=>{
 const block=makeWardrobeBlock(preset('SATIN'),true,['wa_dress_color'],'WA_P_SATIN');
 const memory:Record<string,unknown>={};
 const drafts=new DraftStore({get:async key=>({[key]:structuredClone(memory[key])}),set:async value=>Object.assign(memory,structuredClone(value))});
 const old:WorkbenchDraft={prompt:'手写人像配方',inputs:{identity:false,source:false,decompose:false,white:false,recipe:true}};
 await drafts.save(old);
 const saved=await drafts.save({...old,inputs:{...old.inputs!,parameters:[block]}},old);
 assert.equal(saved.saved,true);
 assert.equal(saved.draft.prompt,old.prompt);
 assert.deepEqual(parameterBlocks(saved.draft.inputs?.parameters),[block]);
 assert.equal((await drafts.save({...old,prompt:'另一工作台更新'},old)).saved,false);
 assert.deepEqual(wardrobeEditorState(saved.draft.inputs?.parameters?.[0].wardrobe),{
  choice:preset('SATIN'),lockedVariables:['wa_dress_color'],compact:true,preset:'WA_P_SATIN'
 });
 const future={...block,text:'按将来版本冻结的旧正文',wardrobe:{...block.wardrobe,version:'2.0.0',choice:{...blank(),selections:{wa_future:['WA_FUTURE']}}}};
 assert.deepEqual(parameterBlocks([future]),[future]);
 assert.deepEqual(wardrobeEditorState(future.wardrobe).choice,blank());
 assert.throws(()=>parameterBlocks([{...block,id:'female_body'}]),/不匹配/);
 assert.throws(()=>parameterBlocks([{...block,wardrobe:{...block.wardrobe,locks:['wa_invalid']}}]),/锁定/);
});

test('real JobManager routes a wardrobe-only change with selected reference roles and freezes it for history and backup',async()=>{
 const db=new Store('wardrobe-'+crypto.randomUUID());
 const restored=new Store('wardrobe-copy-'+crypto.randomUUID());
 await db.seed();
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
 const imageGlobals=globalThis as unknown as Record<string,unknown>;
 const originalImageGlobals={createImageBitmap:imageGlobals.createImageBitmap,OffscreenCanvas:imageGlobals.OffscreenCanvas};
 Object.assign(imageGlobals,{
  createImageBitmap:async()=>({width:1,height:1,close(){}}),
  OffscreenCanvas:class{getContext(){return{drawImage(){}}}async convertToBlob(){return new Blob(['thumb'],{type:'image/webp'});}}
 });
 const calls:{jobId:string;prompt:string;images:Parameters<JobBridge['submit']>[3]}[]=[];
 const nativeJob=(id:string)=>({id,kind:'generate' as const,stage:'本地模拟',createdAt:1});
 const bridge:JobBridge={
  upload:async blob=>(await blob.text()).padEnd(64,'0'),
  submit:async (jobId,kind,prompt,images,ratio)=>{
   validateRequest({id:'wardrobe-test',op:'submit',jobId,kind,prompt,images,ratio});
   calls.push({jobId,prompt,images});
   return {...nativeJob(jobId),state:'running'};
  },
  query:async id=>({...nativeJob(id),state:'done',outputs:[{key:'synthetic-result',mime:'image/png',size:png.length}]}),
  download:async()=>new Blob([png],{type:'image/png'}),
  cancel:async id=>({...nativeJob(id),state:'cancelled'}),
 };
 const prefs=structuredClone(DEFAULT_PREFS);
 const deliberate=change(change(preset('SATIN'),'outer','WA_OUTER_SHAWL'),'outer_fabric','WA_OUTER_FABRIC_PILE');
 const edited=change(change(deliberate,'outer','WA_OUTER_NONE'),'neck','WA_NECK_NONE');
 const block=makeWardrobeBlock(edited,true,['wa_dress_color'],'WA_P_SATIN');
 const req:CreateRequest={
  kind:'generate',provider:'codex',mode:'reference',forceNew:true,count:1,ratio:'3:4',sourceId:'sample',characterId:'card',prompt:'拍摄一位成人站在旧书店中。',
  inputs:{source:false,recipe:true,identity:true,decompose:true,decomposeId:'decompose',white:false,whiteId:'white',parameters:[block]},
 };
 try{
  for(const id of ['sample','face','decompose','white']){
   const content=({sample:'ccd',face:'faa',decompose:'dec',white:'aaa'} as Record<string,string>)[id];
   await db.saveAsset({id,kind:'source',name:id,mime:'image/png',width:1,height:1,size:content.length,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob([content]),thumb:new Blob(['thumb'])});
  }
  await db.put('cards',{id:'card',name:'人物',description:'',tags:[],sourceIds:['face'],mainSourceId:'face',versions:[],referenceAssetIds:['face'],createdAt:1,updatedAt:1});
  const manager=new JobManager(db,bridge,async()=>prefs);
  const run=async (request:CreateRequest)=>{
   const [job]=await manager.create(request);
   for(let i=0;i<120;i++){
    const stored=await db.get('jobs',job.id);
    if(stored?.status==='done')return stored;
    assert.notEqual(stored?.status,'failed',stored?.error??'本地任务失败');
    await new Promise(resolve=>setTimeout(resolve,10));
   }
   throw Error('本地模拟任务未完成');
  };
  const saved=await run(req);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].images.map(image=>[image.key.slice(0,3),image.role]),[['dec','source'],['faa','identity']]);
  assert.ok(calls[0].prompt.includes(block.text));
  assert.match(calls[0].prompt,/拆解图.*不采用其人物身份/);
  assert.match(calls[0].prompt,/去除颈饰/);
  assert.match(calls[0].prompt,/省去外搭|无外搭/);
  assert.doesNotMatch(calls[0].prompt,/皮草|珍珠|双肩半披肩/);
  assert.deepEqual(saved.snapshot.inputs?.parameters,[block]);
  const work=(await db.all('creations')).find(c=>c.jobId===saved.id)!;
  assert.deepEqual(work.actualReferenceIds,['decompose','face']);
  assert.ok(work.effectivePrompt?.endsWith(calls[0].prompt));

  await run({...req,inputs:{...req.inputs!,recipe:false}});
  assert.ok(calls[1].prompt.includes(block.text));
  assert.doesNotMatch(calls[1].prompt,/旧书店/);
  await run({...req,inputs:{...req.inputs!,parameters:undefined}});
  assert.doesNotMatch(calls[2].prompt,/服装与配饰|墨绿色|去除颈饰/);
  const backup=await exportBackup(db,prefs);
  await importBackup(restored,backup,'copy');
  const restoredWork=await restored.get('creations',work.id);
  assert.deepEqual(restoredWork?.snapshot.inputs?.parameters,[block]);
  assert.equal(restoredWork?.effectivePrompt,work.effectivePrompt);
  assert.deepEqual(restoredWork?.actualReferenceIds,['decompose','face']);
 }finally{
  Object.assign(imageGlobals,originalImageGlobals);
  await db.close();await restored.close();
 }
});
