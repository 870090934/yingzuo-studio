import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Store,TABLES} from '../src/background/store';
import {createLookAPI,inspectLook} from '../src/background/portrait-look';
import {readLookContext} from '../src/background/look-context';
import {compileOwner,legacyLook} from '../src/background/look-owners';

import {blank,initialConfig,preview} from '../src/shared/configurator';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import type {Receipt} from '../src/shared/portrait-look';
import type {WorkbenchDraft} from '../src/shared/types';

async function fixture(){
 const store=new Store('portrait-look-'+crypto.randomUUID());
 const prefs=structuredClone(DEFAULT_PREFS);
 Object.assign(prefs.quick,{characterId:'alice',ratio:'1:1',count:1,batch:'variants',mode:'prompt',preserveFrom:{identity:['人物'],reference:[]}});
 const draft:WorkbenchDraft={prompt:'自然棚拍',inputs:{source:false,identity:true,recipe:true,white:false,decompose:false}};
 const local={prefs,draft,colorRevision:'initial'};
 const read=()=>readLookContext(store,{get:async()=>structuredClone(local)} as unknown as Pick<chrome.storage.StorageArea,'get'>);
 await store.put('cards',{id:'alice',name:'人物A',createdAt:1,updatedAt:2,tags:[],description:'PRIVATE-CARD-TEXT',
  sourceIds:['photo'],mainSourceId:'photo',versions:[]});
 await store.saveAsset({id:'photo',kind:'portrait',name:'photo',createdAt:1,width:1,height:1,size:1,mime:'image/png',favorite:false,tags:[],collection:'',
  blob:new Blob(['1']),thumb:new Blob(['1'])});
 const before=()=>Promise.all(TABLES.map(t=>store.all(t)));
 const api=createLookAPI(read),opened=await api.open();
 const choice={creationKey:opened.creationKey,look:legacyLook(opened.context.owners),picked:[] as string[],mode:'full' as const};
 return {store,local,read,before,api,opened,choice};
}
test('A reads real owners, previews full and short, expands only selected groups, leaves all stores unchanged',async()=>{
 const {api,opened,choice,local,before,read}=await fixture();
 const old=await before(),oldLocal=structuredClone(local);
 assert.equal(opened.stopReason,undefined);assert.equal(opened.context.person?.card.revision,'2');
 assert.deepEqual(Object.keys(api).sort(),['inspect','open']);assert.deepEqual(opened.operations,['open','inspect']);
 const first=await api.inspect(choice);assert.equal(first.bodyState,'current');assert.equal(first.taskRatio,'1:1');
 const camera=first.differences.find(r=>r.owner==='camera_variation'&&r.source==='selection')!;
 const derived=first.differences.find(r=>r.source==='derived')!;
 const color=first.differences.find(r=>r.owner==='photographic_color')!;
 const next=await api.inspect({...choice,picked:[camera.id,color.id]});
 assert.equal(next.stopReason,undefined);assert.equal(next.approval,undefined);assert.equal(next.bodyState,'candidate');
 assert.deepEqual(next.picked,[camera.id,color.id]);assert.deepEqual(next.confirmationIds,[camera.id,derived.id,color.id]);
 assert.equal(next.taskRatio,'3:4');assert.deepEqual(next.attachments.map(r=>r.asset.id),['photo']);assert.doesNotMatch(next.full,/PRIVATE-CARD-TEXT/);
 const host=await read();
 for(const [compact,text] of [[false,next.full],[true,next.short]] as const){
  assert.ok(text.includes(preview(host.libraries.photographic_color.lib,{selections:{PC_A01_HUE_BIAS:['PC_A01_HUE_BIAS_ROSE']},custom_values:{}},compact).text));
  assert.ok(text.includes(preview(host.libraries.camera_variation.lib,{selections:{aspect_ratio:['R02']},custom_values:{}},compact).text));
  assert.match(text,/目标画幅：3:4/);
 }
 assert.notEqual(next.full,next.short);
 assert.equal((await api.inspect({...choice,picked:[derived.id]})).stopReason?.code,'DEPENDENCY');
 assert.deepEqual(await before(),old);assert.deepEqual(local,oldLocal);
});
test('conflict uses both current bodies and ratio; clearing just color recovers camera candidate',async()=>{
 const {api,local,choice}=await fixture();local.draft.prompt='肖像；保持中性色彩';
 const initial=await api.inspect(choice);
 const mains=initial.differences.filter(r=>r.source==='selection');
 const denied=await api.inspect({...choice,picked:mains.map(r=>r.id)});
 assert.equal(denied.bodyState,'fallback');assert.equal(denied.stopReason?.code,'CONFLICT');assert.equal(denied.full,initial.full);
 assert.equal(denied.short,initial.short);assert.equal(denied.taskRatio,'1:1');assert.deepEqual(denied.stopReason.keys,[mains[1].effectiveKey]);
 const ok=await api.inspect({...choice,picked:[mains[0].id]});assert.equal(ok.bodyState,'candidate');assert.equal(ok.taskRatio,'3:4');
});
test('missing person, expired look, unreadable legacy block and absent reference are readable states',async()=>{
 const {api,choice,local,store,read}=await fixture();
 const stale=await api.inspect({...choice,look:{...choice.look,revision:'old'}});
 assert.equal(stale.bodyState,'unavailable');assert.equal(stale.full,'');assert.equal(stale.taskRatio,null);
 const block=compileOwner((await read()).libraries.camera_variation,{...blank(),selections:{aspect_ratio:['R02']}},false).block;
 local.draft.inputs!.parameters=[{...block,ratio:'16:9'}];
 assert.equal((await api.inspect(choice)).stopReason?.code,'REBUILD_OWNER');
 delete local.draft.inputs!.parameters;
 await store.remove('assets','photo');assert.equal((await api.open()).context.references[0].available,false);
 local.prefs.quick.characterId='missing';assert.equal((await api.open()).context.person,null);
 const host=await read();const empty=await createLookAPI(async()=>({...host,entries:[],stopReason:undefined})).open();
 assert.deepEqual(empty.looks,[]);assert.equal(empty.stopReason?.code,'EMPTY_CATALOG');
});
test('two adopted fields keep their own receipt origins through a third browsed Look and a later undo',async()=>{
 const {read,choice,local}=await fixture();let host=await read();
 const seed=await inspectLook(host,choice);
 const [camera,ratio,color]=seed.differences;
 local.draft.inputs!.parameters=Object.entries(host.entries[0].modules).map(([id,c])=>compileOwner(host.libraries[id as keyof typeof host.libraries],c,false).block);
 host=await read();
 const receipt=(id:string,rows:typeof seed.differences):Receipt=>({id,look:{id:'look-'+id,revision:'2'},requestId:id,creationKey:choice.creationKey,shot:host.context.shot,
  card:host.context.person!.card,lookTitle:id,subject:'A',mode:'full',action:'apply',atRevision:id,previewDigest:id,canUndo:true,writes:rows.map(difference=>({difference,generation:id}))});
 const a=receipt('A',[camera,ratio]),b=receipt('B',[color]);
 const observed=await inspectLook(host,choice,[a,b]);
 assert.deepEqual(observed.effective.map(row=>row.origin.kind==='look'?row.origin.receiptId:null),['A','B','A']);
 const undo:Receipt={...b,id:'undo-B',action:'undo',reverses:b.id,writes:[{generation:'3',difference:{...color,after:null,afterOrigin:null}}]};
 local.draft.inputs!.parameters.pop();host=await read();
 const restored=await inspectLook(host,choice,[a,b,undo]);
 assert.deepEqual(restored.effective.map(row=>row.origin.kind==='look'?row.origin.receiptId:null),['A','A']);
});
test('independent read requests keep original context, look revision and mode across A/B/A',async()=>{
 const {api,choice,read,local}=await fixture();
 const original=await read();
 let resume!:()=>void;
 const first=createLookAPI(async()=>{await new Promise<void>(r=>resume=r);return original;});
 const delayed=first.inspect(choice);
 local.prefs.quick.characterId='B';
 assert.equal((await api.inspect(choice)).stopReason?.code,'STALE_CONTEXT');
 local.prefs.quick.characterId='alice';local.colorRevision='next';
 const current=await api.inspect({...choice,mode:'short'});
 resume();const old=await delayed;
 assert.equal(old.mode,'full');assert.equal(current.mode,'short');assert.notEqual(old.context.basis,current.context.basis);
 assert.notEqual(current.previewDigest,old.previewDigest);
});

test('owner lock and edited professional option are read from the saved library without migrating it',async()=>{
 const {store,choice,api,read}=await fixture(),before=await read();
 const owner='photographic_color',library=structuredClone(before.libraries[owner].lib);
 const option=library.variables.find(v=>v.id==='PC_A01_HUE_BIAS')!.options.find(o=>o.id==='PC_A01_HUE_BIAS_ROSE')!;
 option.prompt='当前本地色库的玫瑰灰粉描述';option.semantic!.phrase='本地粉调';
 const config={...initialConfig(library),library,lockedVariables:['PC_A01_HUE_BIAS']},record={id:owner,version:6,config};
 await store.put('meta',{id:'parameter-library:'+owner,value:record});
 const o=await api.open();assert.notEqual(legacyLook(o.context.owners).revision,choice.look.revision);
 assert.equal((await api.inspect(choice)).stopReason?.code,'STALE_PLAN');
 const next={...choice,look:legacyLook(o.context.owners)};
 const rows=(await api.inspect(next)).differences;const color=rows.find(r=>r.owner===owner)!;
 assert.equal(color.state,'locked');assert.equal((await api.inspect({...next,picked:[color.id]})).bodyState,'fallback');
 config.lockedVariables=[];record.version++;
 await store.put('meta',{id:'parameter-library:'+owner,value:record});
 const unlocked=await api.inspect({...next,picked:[color.id]});
 assert.match(unlocked.full,/当前本地色库的玫瑰灰粉描述/);assert.match(unlocked.short,/本地粉调/);
 assert.deepEqual((await store.get('meta','parameter-library:'+owner))!.value,record);
});
