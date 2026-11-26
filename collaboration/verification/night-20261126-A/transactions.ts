import {planLookGeneration} from '../../../src/background/look-generation';
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {Store} from '../../../src/background/store';
import {JobManager} from '../../../src/background/jobs';
import {LookDraft} from '../../../src/background/look-draft';
import {LookWriter} from '../../../src/background/look-write';
import {DraftStore} from '../../../src/background/draft';
import {DEFAULT_PREFS} from '../../../src/shared/defaults';
import {newStoryboard,storyboardPresets} from '../../../src/shared/storyboard-presets';
import {artPreset} from '../../../src/shared/art-style/catalog';
import {makeArtStyleBlock,newArtChoice} from '../../../src/shared/art-style/recipe';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC','base64');
Object.assign(globalThis,{createImageBitmap:async()=>({width:1,height:1,close(){}}),OffscreenCanvas:class{getContext(){return {drawImage(){}}}async convertToBlob(){return new Blob(['t'])}}});
async function wait(check:()=>Promise<boolean>){for(let i=0;i<400;i++){if(await check())return;await new Promise(r=>setTimeout(r,10));}throw Error('state timeout')}
async function unknownFifth(){
 const db=new Store('night-a19-'+crypto.randomUUID());await db.seed();
 try{
 const board=newStoryboard(storyboardPresets.find(x=>x.id==='pink-room-9')!);
 board.shots[4].performance='仅第五镜 A19 合成标记';
 const calls:string[]=[],queries:string[]=[];let unknown='',resume=false;
 const result=(id:string,state:string)=>({id,state,stage:state,kind:'generate',createdAt:1,...(state==='done'?{outputs:[{key:id,mime:'image/png',size:png.length}]}:{})});
 const jobs=new JobManager(db,{upload:async()=>{throw Error('unexpected attachment')},submit:async(id,k,p)=>{calls.push(id);if(p.includes('仅第五镜 A19'))unknown=id;return result(id,'running')},query:async id=>{queries.push(id);return result(id,id===unknown&&!resume?'interrupted':'done')},cancel:async()=>{throw Error('unexpected cancel')},download:async()=>new Blob([png],{type:'image/png'})},async()=>structuredClone(DEFAULT_PREFS));
 const [group,duplicate]=await Promise.all([1,2].map(()=>jobs.create({kind:'generate',provider:'codex',mode:'prompt',batch:'series',storyboard:board,prompt:'A19 合成组照',inputs:{identity:false,source:false,recipe:true,white:false,decompose:false}})));
 assert.deepEqual(duplicate.map(x=>x.id),group.map(x=>x.id));await wait(async()=>(await db.all('jobs')).filter(x=>x.status==='done').length===8&&(await db.get('jobs',group[4].id))?.status==='interrupted');
 assert.equal((await db.get('jobs',group[4].id))?.nativeId,unknown);assert.equal(calls.length,9);
 resume=true;await jobs.reconcile(group[4].id);await wait(async()=>(await db.all('creations')).length===9);
 assert.equal(queries.at(-1),unknown);assert.equal(calls.length,9);assert.equal(new Set(calls).size,9);
 console.log(JSON.stringify({id:'A19',shots:9,unknownIndex:5,originalNativeIdQueried:true,submitCalls:calls.length,works:9}));
 }finally{await db.close()}
}
async function removeArt(){
 const db=new Store('night-a29-'+crypto.randomUUID());await db.seed();
 try{
 const prefs=structuredClone(DEFAULT_PREFS);Object.assign(prefs.quick,{count:1,characterId:'alice',ratio:'3:4',mode:'prompt',batch:'variants'});
 const art=makeArtStyleBlock(newArtChoice(artPreset('screenprint')!,'background',{kind:'background'}));
 const original={prefs,draft:{prompt:'手写 A29',inputs:{identity:true,source:false,recipe:true,white:false,decompose:false,parameters:[art]}}};
 const id='face';await db.saveAsset({id,name:'合成',kind:'portrait',createdAt:1,width:1,height:1,mime:'image/png',size:png.length,tags:[],favorite:false,collection:'',blob:new Blob([png]),thumb:new Blob([png])});
 await db.put('cards',{id:'alice',name:'合成人物',createdAt:1,updatedAt:1,versions:[],tags:[],description:'',sourceIds:[id],mainSourceId:id});
 const repo=new LookDraft(db,{get:async()=>structuredClone(original),set:async()=>{throw Error('unexpected write')}});
 const api=new LookWriter(repo),open=await api.open(),look=open.looks.find(l=>l.id==='PS01')!;
 const query={creationKey:open.creationKey,look,mode:'full' as const,picked:[]};
 const row=(await api.inspect(query)).differences.find(r=>r.owner==='camera_variation'&&r.state==='available')??(await api.inspect(query)).differences.find(r=>r.owner==='camera_variation'&&r.source==='selection')!;
 const inspection=await api.inspect({...query,picked:[row.id]});assert.ok(inspection.approval,inspection.stopReason?.message);
 const receipt=await api.dispatch({action:'apply',approval:inspection.approval,creationKey:open.creationKey,requestId:'night-a29'});
 assert.equal(receipt.state,'applied');const current=(await repo.current())!,old=structuredClone(current.draft);
 const frozen=await planLookGeneration(repo,{kind:'generate',prompt:old.prompt,inputs:old.inputs});assert.ok(frozen);const oldFull=frozen.preview.frozen.full;assert.ok(oldFull.includes(art.text));
 const inputs={...old.inputs!,parameters:old.inputs!.parameters!.filter(b=>b.id!==art.id)};
 assert.ok(inputs.parameters.some(b=>b.id==='camera_variation'));assert.ok(old.inputs?.parameters?.some(b=>b.id===art.id));
 assert.ok((await new DraftStore(repo).save({...old,inputs},old)).saved);const latest=(await repo.current())!;
 assert.deepEqual(JSON.parse(JSON.stringify(latest.draft.inputs!.parameters)),JSON.parse(JSON.stringify(inputs.parameters)));const next=await planLookGeneration(repo,{kind:'generate',prompt:latest.draft.prompt,inputs:latest.draft.inputs});assert.ok(next);assert.ok(!next.preview.frozen.full.includes(art.text));assert.equal(frozen.preview.frozen.full,oldFull);assert.equal(latest.draft.prompt,'手写 A29');assert.deepEqual(await api.check(open.creationKey,'night-a29'),receipt);
 console.log(JSON.stringify({id:'A29',look:look.id,removed:art.id,remaining:inputs.parameters.map(b=>b.id),receiptStillReadable:true,prompt:latest.draft.prompt}));
 }finally{await db.close()}
}
let error=false;for(const [name,fn] of [['A19',unknownFifth],['A29',removeArt]] as const)try{await fn()}catch(e){console.error(name,e);error=true}process.exitCode=error?1:0;
