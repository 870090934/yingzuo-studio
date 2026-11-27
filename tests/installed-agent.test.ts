import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {createInstalledAgent,isTrustedAgentPage} from '../src/background/installed-agent';
import {Store} from '../src/background/store';
import {createG2Fixture} from '../collaboration/verification/global-agent-g2-host/fixture';
import {DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {DEFAULT_PREFS} from '../src/shared/defaults';
import {photographyLibraries} from '../src/shared/parameter-catalog';
import {lookDraftId,type Ledger} from '../src/background/look-draft';
import type {Template} from '../src/shared/types';

const extId='abcdefghijklmnopabcdefghijklmnop';
Object.assign(globalThis,{chrome:{runtime:{id:extId}}});
const sender=(tab=1)=>({id:extId,url:'chrome-extension://'+extId+'/index.html?standalone=1',documentId:'doc-'+tab,tab:{id:tab,windowId:tab},frameId:0}) as chrome.runtime.MessageSender;
async function setup(){
 const f=await createG2Fixture();
 const template:Template={...DEFAULT_TEMPLATES[0],id:'saved-photo',name:'我的摄影组合',kind:'generation',version:6,photography:{schema:1,modules:[
  {id:'camera_variation',libraryVersion:photographyLibraries.camera_variation.version,preset:'',choice:{selections:{aspect_ratio:['R02']},custom_values:{}}},
  {id:'lighting',libraryVersion:photographyLibraries.lighting.version,preset:'',choice:{selections:{CR:['CR03']},custom_values:{}}}
 ]}};
 await f.store.put('templates',template);
 return {...f,template,installed:createInstalledAgent(f.store)};
}
test('I02 rejects content/embedded/other-tool senders and never seeds an empty legacy draft',async()=>{
 const db=new Store('empty-agent-'+crypto.randomUUID()),agent=createInstalledAgent(db);
 for(const bad of [{frameId:1},{url:'https://example.org/'},{documentId:undefined},{url:sender().url+'&token=x'},{id:'other'}]){
  assert.equal(isTrustedAgentPage({...sender(),...bad}),false);
  await assert.rejects(agent.handle({op:'agent.open'},{...sender(),...bad}));
 }
 const {sessionId:s}=await agent.handle({op:'agent.open'},sender()) as {sessionId:string};
 assert.ok(s);
 const result=await agent.handle({op:'agent.discuss',sessionId:s,userText:'如何拍侧光？'},sender()) as any;
 assert.equal(result.data.intent,'advice');
 assert.deepEqual(await agent.handle({op:'agent.taskSubmit',sessionId:s},sender()),{ok:false,reason:'BLOCKED_MAPPING'});
 assert.equal((await agent.handle({op:'agent.read',sessionId:s,request:{tool:'list_capabilities'}},sender(2)) as any).code,'DENIED');
 assert.deepEqual(await db.all('meta'),[]);assert.deepEqual(await db.all('jobs'),[]);
});
test('I03 saved template and user-confirmed subset use real G2; two windows preserve original receipt and CAS',async()=>{
 const {installed,store,template}=await setup();
 const op=async(name:string,data:any={},page=1):Promise<any>=>installed.handle({op:'agent.'+name,...data},sender(page));
 const a=await op('open',{planId:template.id}),b=await op('open',{planId:template.id},2);
 assert.equal(a.planName,template.name);assert.equal(a.plan.revision,6);assert.equal(a.plan.edits.length,2);
 const first=await op('preview',{sessionId:a.sessionId,excluded:['lighting/CR']});
 const other=await op('preview',{sessionId:b.sessionId},2);
 const approval={sessionId:a.sessionId,operationId:'once',token:first.value.token};
 const receipt=await op('confirm',approval);
 assert.equal(receipt.value.rows.length,1);assert.deepEqual(receipt.value.rows[0].ratio,{before:'1:1',after:'3:4'});
 assert.deepEqual(await op('confirm',approval),receipt);
 assert.deepEqual(await op('check',{sessionId:a.sessionId,operationId:'once'}),receipt);
 assert.equal((await op('confirm',{sessionId:b.sessionId,token:other.value.token,operationId:'other'},2)).reason,'STALE');
 const draft=(await store.get('meta',lookDraftId))!.value as Ledger;
 assert.equal(draft.prefs.quick.ratio,'3:4');assert.equal(draft.draft.prompt,'保留我的原文');
 assert.deepEqual(draft.draft.inputs?.parameters?.map(p=>p.id),['camera_variation']);
 const original={sessionId:a.sessionId,originalOperationId:approval.operationId};
 assert.equal((await op('undoPreview',original,2)).reason,'DENIED');
 const reverse=await op('undoPreview',original);assert.deepEqual(reverse.value.applied,receipt.value);
 const request={...original,operationId:'reverse-once',token:reverse.value.token};
 const undone=await op('undoConfirm',request);assert.ok(undone.ok);
 assert.deepEqual(await op('undoCheck',{sessionId:a.sessionId,operationId:request.operationId}),undone);
 assert.equal((await op('undoPreview',original)).reason,'STALE');
 assert.equal(((await store.get('meta',lookDraftId))!.value as Ledger).prefs.quick.ratio,'1:1');
 assert.deepEqual(await store.all('jobs'),[]);
});
test('saved template content or reference mask changed after preview invalidates adoption',async()=>{
 const {installed,store,template}=await setup();
 const run=(op:string,args:Record<string,unknown>={}):Promise<any>=>installed.handle({op:'agent.'+op,...args},sender());
 let a=await run('open',{planId:template.id});
 const first=await run('preview',{sessionId:a.sessionId});
 await store.put('templates',{...template,name:'同修订变动'});
 assert.equal((await run('confirm',{sessionId:a.sessionId,token:first.value.token,operationId:'wrong-plan'})).reason,'STALE');
 a=await run('open',{planId:template.id});
 await store.mutate('meta',lookDraftId,row=>{const d=row!.value as Ledger;d.draft.inputs!.identity=!d.draft.inputs!.identity;d.revision++;return row!;});
 assert.equal((await run('read',{sessionId:a.sessionId,request:{tool:'search_cards',query:''}})).code,'STALE');
 assert.equal((await store.all('meta')).filter(x=>x.id.startsWith('global-agent:g2:')).length,0);
});
test('legacy workbench selection exposes scoped metadata, identical names stay distinct, and reconnection revokes the prior document session',async()=>{
 const store=new Store('legacy-agent-'+crypto.randomUUID());
 const prefs=structuredClone(DEFAULT_PREFS);prefs.quick.characterId='person-a';
 const draft={sourceId:'selected',inputs:{source:true,identity:true,recipe:false,white:false,decompose:false}};
 const card={id:'person-a',name:'同名',tags:[],description:'私有原文',sourceIds:['portrait-a'],mainSourceId:'portrait-a',versions:[],referenceAssetIds:['portrait-a'],createdAt:1,updatedAt:7};
 await store.put('cards',card);await store.put('cards',{...card,id:'person-b'});
 for(const id of ['selected','portrait-a','unselected'])await store.put('assets',{
  id,kind:'source',name:'同名',mime:'image/png',width:5,height:5,size:2,createdAt:1,favorite:false,tags:[],collection:''
 });
 const installed=createInstalledAgent(store,async()=>({prefs,draft}));
 const run=(op:string,args:Record<string,unknown>={}):Promise<any>=>installed.handle({op:'agent.'+op,...args},sender());
 const first=await run('open'),search={tool:'search_assets',query:'同名'};
 const found=await run('read',{sessionId:first.sessionId,request:search});
 assert.deepEqual(found.data.items.map((a:any)=>a.id),['portrait-a','selected']);
 assert.equal(new Set(found.data.items.map((a:any)=>a.revision)).size,2);
 const characters=await run('read',{sessionId:first.sessionId,request:{tool:'search_cards',query:'同名'}});
 assert.deepEqual(characters.data.items,[{name:'同名',id:'person-a',revision:'7',activeVersionId:undefined}]);
 draft.inputs.identity=false;draft.inputs.source=false;
 assert.equal((await run('read',{sessionId:first.sessionId,request:search})).code,'STALE');
 const second=await run('open',{catalogue:true});
 assert.equal((await run('read',{sessionId:first.sessionId,request:search})).code,'DENIED');
 const all=await run('read',{sessionId:second.sessionId,request:search});
 assert.equal(all.data.items.length,3);
 const restricted=await run('read',{sessionId:second.sessionId,request:{tool:'read_asset',assetRef:all.data.items[0],purpose:'synthetic-export'}});
 assert.equal(restricted.code,'DENIED');
 assert.deepEqual((await run('read',{sessionId:second.sessionId,request:{tool:'search_cards',query:''}})).data.items,[]);
});

