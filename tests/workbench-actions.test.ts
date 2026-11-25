import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/background/store';
import {JobManager} from '../src/background/jobs';
import type {NativeClient} from '../src/background/native';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {makeSnapshot,reversePrompt} from '../src/shared/domain';
import type {CharacterCard} from '../src/shared/types';

const card:CharacterCard={id:'card',name:'待选人物',tags:[],description:'人物说明',sourceIds:['face'],mainSourceId:'face',versions:[],referenceAssetIds:[],createdAt:1,updatedAt:1};
const until=async(check:()=>Promise<boolean>)=>{for(let i=0;i<100;i++){if(await check())return;await new Promise(r=>setTimeout(r,10));}throw Error('state timeout');};

test('standalone reverse ignores incomplete generation inputs and does not require selected character photos',()=>{
 const prefs=structuredClone(DEFAULT_PREFS);prefs.quick.characterId='card';prefs.quick.modifications='字'.repeat(8001);prefs.quick.modificationReferences=[{assetId:'missing',instruction:''}];
 const snapshot=makeSnapshot({kind:'reverse',sourceId:'sample',preserveFrom:{identity:['发型'],reference:['姿势']}},[card],DEFAULT_TEMPLATES,prefs,[]);
 assert.equal(snapshot.sourceId,'sample');assert.deepEqual(snapshot.identity?.referenceIds,[]);assert.equal(snapshot.identity?.name,'待选人物');assert.equal(snapshot.modifications,'');assert.deepEqual(snapshot.modificationReferences,[]);assert.equal(snapshot.count,1);assert.match(reversePrompt(snapshot),/发型/);
 assert.throws(()=>makeSnapshot({kind:'quick',sourceId:'sample'},[card],DEFAULT_TEMPLATES,prefs,[]),/至少选择/);
});

test('standalone reverse may record pending character requirements without silently switching their source',()=>{
 const snapshot=makeSnapshot({kind:'reverse',sourceId:'sample',preserveFrom:{identity:['发型'],reference:['服装']}},[],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
 assert.deepEqual(snapshot.preserveFrom,{identity:['发型'],reference:['服装']});assert.match(reversePrompt(snapshot),/人物卡待选择/);
});

test('standalone reverse transmits only the uploaded sample and stops after receiving a recipe',async()=>{
 const db=new Store('standalone-reverse-'+crypto.randomUUID());await db.seed();await db.saveAsset({id:'sample',kind:'source',name:'上传样片',mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob(['sample-bytes']),thumb:new Blob(['thumb'])});await db.put('cards',card);
 const prefs=structuredClone(DEFAULT_PREFS);prefs.quick.characterId='card';prefs.quick.modificationReferences=[{assetId:'missing',instruction:''}];
 const calls:any[]=[];const bridge={upload:async(blob:Blob)=>blob.text(),submit:async(...args:any[])=>{calls.push(args);return{};},query:async()=>({state:'done',text:'上传样片的画面配方'})} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>prefs);const [job]=await manager.create({kind:'reverse',sourceId:'sample'});
 await until(async()=>(await db.get('jobs',job.id))?.status==='done');assert.equal(calls.length,1);assert.equal(calls[0][1],'reverse');assert.deepEqual(calls[0][3],[{key:'sample-bytes',role:'source'}]);assert.equal((await db.get('jobs',job.id))?.reversePrompt,'上传样片的画面配方');assert.equal((await db.all('creations')).length,0);await db.close();
});

test('reverse and generate runs both stages automatically and passes only mode-specific generation images',async()=>{
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
 (globalThis as any).createImageBitmap=async()=>({width:1,height:1,close(){}});(globalThis as any).OffscreenCanvas=class{getContext(){return{drawImage(){}}}async convertToBlob(){return new Blob(['thumb'],{type:'image/webp'})}};
 const db=new Store('reverse-and-generate-'+crypto.randomUUID());await db.seed();for(const id of ['sample','face'])await db.saveAsset({id,kind:'source',name:id,mime:'image/png',width:1,height:1,size:1,createdAt:1,favorite:false,tags:[],collection:'',blob:new Blob([id]),thumb:new Blob(['thumb'])});await db.put('cards',{...card,referenceAssetIds:['face']});
 const calls:any[]=[];const bridge={upload:async(blob:Blob)=>blob.text(),submit:async(...args:any[])=>{calls.push(args);return{};},query:async(id:string)=>calls.find(c=>c[0]===id)?.[1]==='reverse'?{state:'done',text:'新反推配方'}:{state:'done',outputs:[{key:'out',mime:'image/png',size:png.length}]},download:async()=>new Blob([png],{type:'image/png'})} as unknown as NativeClient;
 const manager=new JobManager(db,bridge,async()=>DEFAULT_PREFS);const [job]=await manager.create({kind:'quick',mode:'prompt',sourceId:'sample',characterId:'card',prompt:'',modifications:'粉红发色'});
 await until(async()=>(await db.get('jobs',job.id))?.status==='done');assert.deepEqual(calls.map(c=>c[1]),['reverse','generate']);assert.deepEqual(calls[0][3],[{key:'sample',role:'source'}]);assert.deepEqual(calls[1][3],[{key:'face',role:'identity'}]);assert.match(calls[1][2],/新反推配方/);assert.match(calls[1][2],/粉红发色/);assert.equal((await db.all('creations')).length,1);await db.close();
});
