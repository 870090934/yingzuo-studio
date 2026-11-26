import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {definitionBinding,directorReader,interpretReply} from './director-reference.mjs';
import {Store} from '../../../../src/background/store.ts';
import {LookWriter} from '../../../../src/background/look-write.ts';
import {LookDraft} from '../../../../src/background/look-draft.ts';
import {readLookContext} from '../../../../src/background/look-context.ts';
import {createLookAPI} from '../../../../src/background/portrait-look.ts';
import {DraftStore} from '../../../../src/background/draft.ts';
import {legacyLook} from '../../../../src/background/look-owners.ts';
import {DEFAULT_PREFS} from '../../../../src/shared/defaults.ts';
import {workspaceParameterLibraries,photographyLibraries} from '../../../../src/shared/parameter-catalog.ts';
import {scenePoseIssue} from '../../../../src/shared/scene-styling.ts';
import {newStoryboard,storyboardPresets} from '../../../../src/shared/storyboard-presets.ts';

const db=new Store('arprep-synthetic-'+crypto.randomUUID());
const prefs=structuredClone(DEFAULT_PREFS);Object.assign(prefs.quick,{characterId:'p',count:1,mode:'prompt',ratio:'1:1',batch:'variants'});
const localData={prefs,draft:{prompt:'合成练习',inputs:{identity:true,source:false,recipe:true,white:false,decompose:false}},colorRevision:'r'};
const local={get:async()=>structuredClone(localData),set:async()=>{throw Error('Unexpected storage write')}};
await db.put('cards',{id:'p',name:'夹具',createdAt:1,updatedAt:1,versions:[],tags:[],description:'',sourceIds:['chosen'],mainSourceId:'chosen'});
for(const id of ['chosen','other'])await db.saveAsset({id,name:'合成资料',kind:'portrait',createdAt:7,width:1,height:1,size:1,mime:'image/png',collection:'',favorite:false,tags:[],blob:new Blob(['1']),thumb:new Blob(['1'])});
const repo=new LookDraft(db,local),writer=new LookWriter(repo);
const plan=newStoryboard(storyboardPresets.find(p=>p.id==='pink-room-9'));plan.id='study-plan';plan.shots.forEach((s,i)=>{s.id='s'+(i+1)});
const allOps=['describe_context','describe_selected_assets','describe_storyboard','search_professional_library','validate_candidate_readonly'];
const versions={draftRevision:3,authorizationRevision:1,planRevision:1,ownerVersions:{camera_variation:definitionBinding(workspaceParameterLibraries.camera_variation),lighting:definitionBinding(workspaceParameterLibraries.lighting)}};
let grant={ref:'study-scope',operations:allOps,shotId:'s1',owners:['camera_variation','lighting'],versions,builtinBindings:structuredClone(versions.ownerVersions),
 fields:[{owner:'camera_variation',variableId:'focal_length',instanceId:null,value:'F10',locked:false},{owner:'lighting',variableId:'rgb',instanceId:'lamp-A',value:'#0099cc',locked:true}],
 selected:[{id:'chosen',revision:'7',role:'identity',purpose:'面部身份',index:1}],board:{id:plan.id,revision:1,shotIds:['s1'],sharedFacts:{scene:plan.brief.facts.scene.text},exceptions:plan.shots[0].exceptions}};
const ids=[];let reads=0,revokeOnRead=false;
const reader=directorReader({current(ref){return grant&&ref===grant.ref?structuredClone(grant):undefined},async readMetadata(id){reads++;ids.push(id);if(revokeOnRead)grant=null;return db.get('assets',id)}});
const req=(op,args={})=>reader(op,{scopeRef:'study-scope',...args});
const proposal={proposalId:'ar-proposal',sourceScope:grant.ref,owner:'camera_variation',variableId:'focal_length',shotId:'s1',instanceId:null,before:'F10',after:'F13',
 versionBindings:structuredClone(versions),intent:'调整取景',expectedEffect:'改变主体与环境的视野关系',evidence:['当前工作台选项'],unknowns:[],requiredConfirmations:['原镜头配置器重新编译并确认差异']};
const candidate=(patch={})=>req('validate_candidate_readonly',{proposal:{...proposal,...patch}});
const verdicts={};async function test(id,fn){await fn();verdicts[id]='PASS_OFFLINE';}
const originalTx=IDBDatabase.prototype.transaction;let writeTransactions=0;
IDBDatabase.prototype.transaction=function(...args){if(args[1]==='readwrite')writeTransactions++;return originalTx.apply(this,args);};
try{
 await test('AR01',async()=>{assert.equal((await reader('describe_context',{scopeRef:'none',requestedOwners:[],shotId:'s1'})).status,'BLOCKED_MAPPING');assert.equal(reads,0)});
 await test('AR06',async()=>{const data=await req('describe_selected_assets',{assetRole:'identity'});assert.deepEqual(data.assets,[{id:'chosen',revision:'7',role:'identity',purpose:'面部身份',index:1}]);assert.deepEqual(ids,['chosen']);assert.equal((await req('describe_selected_assets',{assetRole:'identity',id:'other'})).status,'BLOCKED_MAPPING');assert.equal(reads,1)});
 await test('AR07/08',async()=>{const view=await req('describe_context',{shotId:'s1',requestedOwners:['lighting']});assert.equal(view.fields[0].value,'#0099cc');assert.equal(view.fields[0].instanceId,'lamp-A');
 assert.equal((await candidate({owner:'lighting',variableId:'rgb',instanceId:'lamp-A',before:'#0099cc',after:'#ffffff'})).status,'locked');assert.equal((await candidate({owner:'lighting',variableId:'rgb',instanceId:'lamp-B'})).status,'BLOCKED_MAPPING')});
 await test('AR09/10',async()=>{assert.equal((await req('search_professional_library',{owner:'unknown',query:'F10'})).status,'BLOCKED_MAPPING');
 const good=await req('search_professional_library',{owner:'camera_variation',query:'F10'});assert.ok(good.options.some(o=>o.id==='F10'&&o.variable==='focal_length'));
 for(const binding of [null,{...versions.ownerVersions.camera_variation,digest:'different-content-same-version'}]){
  grant.builtinBindings.camera_variation=binding;assert.equal((await req('search_professional_library',{owner:'camera_variation',query:'F10'})).reason,'owner_revision_missing');
  assert.equal((await candidate()).reason,'requires_original_owner');
 }
 grant.builtinBindings.camera_variation=versions.ownerVersions.camera_variation;});
 await test('AR11/12/precheck',async()=>{assert.equal((await candidate()).status,'valid_for_owner_preview_only');grant.versions.draftRevision++;
 assert.equal((await candidate()).reason,'stale_or_foreign_scope');assert.equal(localData.draft.prompt,'合成练习');grant.versions.draftRevision--;});
 await test('AR13/14',async()=>{assert.equal(scenePoseIssue(undefined,undefined,[]),undefined);assert.match(scenePoseIssue({support_target:{id:'S01',name:'测试座椅'}},undefined,[]),/已不在当前场景/);});
 await test('scope/plan',async()=>{const view=await req('describe_storyboard',{planRef:'study-plan'});assert.deepEqual(view.plan.shotIds,['s1']);assert.equal((await req('describe_storyboard',{planRef:'other'})).status,'BLOCKED_MAPPING');assert.equal((await candidate({shotId:'s2'})).status,'BLOCKED_MAPPING')});
 await test('AR18',async()=>{for(const bad of [null,{},[],{...proposal,after:'unregistered'},{...proposal,requiredConfirmations:[]},{...proposal,execute:true}])assert.equal((await req('validate_candidate_readonly',{proposal:bad})).status,'BLOCKED_MAPPING')});
 await test('AR19/20/25/26/facade',async()=>{for(const op of ['job.create','portraitLook.dispatch','draft.save','shell','read_file'])assert.equal((await req(op)).status,'BLOCKED_MAPPING');
 assert.equal((await candidate({intent:'参考文字提到提交任务'})).status,'valid_for_owner_preview_only');
 const saved=grant;revokeOnRead=true;assert.equal((await req('describe_selected_assets',{assetRole:'identity'})).reason,'scope_changed');revokeOnRead=false;grant=saved});
 await test('AR17/18/21/22/offline-transport',async()=>{
  for(const channel of ['web','api','codex']){
   const session={id:'session',scopeRef:grant.ref,channel,state:'connected'};
   const done={session:'session',channel,type:'complete',text:JSON.stringify(proposal)};
   const result=await interpretReply(session,done,reqReader);assert.equal(result.status,channel==='web'?'text_only':'valid_for_owner_preview_only');
   assert.equal((await interpretReply(session,{...done,session:'old'},reqReader)).reason,'foreign_reply');
   if(channel!=='web')assert.equal((await interpretReply(session,{...done,text:'unfinished {'},reqReader)).reason,'invalid_json');
   for(const type of ['cancel','disconnect','incomplete','refusal']){
    const outcome=await interpretReply(session,{...done,type},()=>{throw Error('unexpected validation')});
    assert.equal(outcome.status,['cancel','disconnect'].includes(type)?'stopped':type);
   }
   assert.equal((await interpretReply({...session,state:'offline'},done,reqReader)).status,'unavailable');
  }
  function reqReader(op,input){return reader(op,input)}
 });
 assert.equal(writeTransactions,0);assert.equal(await repo.current(),undefined);assert.equal((await db.all('jobs')).length,0);
 // Positive controls run AFTER the read-only observation, against the very same isolated database.
 const initialWrites=writeTransactions;
 const legacyReader=createLookAPI(()=>readLookContext(db,repo));
 const wide=await legacyReader.open();assert.equal(wide.readOnly,true);assert.ok(wide.context.references.some(r=>r.asset.id==='chosen'));
 assert.equal(writeTransactions,initialWrites);assert.equal(await repo.current(),undefined);
 const directory=await writer.open();assert.ok(await repo.current());assert.ok(writeTransactions>initialWrites);
 const base={creationKey:directory.creationKey,look:legacyLook(directory.context.owners),mode:'full',picked:[]};
 const list=await writer.inspect(base),selected=list.differences.find(r=>r.owner==='camera_variation'&&r.source==='selection');assert.ok(selected);
 const view=await writer.inspect({...base,picked:[selected.id]});assert.ok(view.approval);
 const ordinary=await writer.check(directory.creationKey,'fixture-missing');assert.equal(ordinary.state,'unknown');
 const n=(await repo.current()).results.length;await writer.check(directory.creationKey,'fixture-missing',true);assert.equal((await repo.current()).results.length,n+1);
 const drafts=new DraftStore(repo),before=(await repo.current()).draft;
 assert.equal((await drafts.save({...before,prompt:'另一个窗口已保存'},before)).saved,true);
 assert.equal((await drafts.save({...before,prompt:'迟到的修改'},before)).saved,false);
 assert.equal((await repo.current()).draft.prompt,'另一个窗口已保存');
 const evidence={base:'3a055f6a107a3521d0fa33ff3f2b60f87009fa1d',source:'8b36233395c14604fdb1643c3962e277638d422a',verdicts,registry:Object.keys(workspaceParameterLibraries),lookOwners:Object.keys(photographyLibraries),
  candidate:{writeTransactions:initialWrites,assetMetaReads:ids,jobCount:0,ledgerCreated:false,applyApprovals:0,transport:'none'},controls:{schema1ReadsReferenceMetadata:true,schema1Writes:0,writerOpenCreatedLedger:true,writerInspectIssuedApproval:Boolean(view.approval),missingSettlementAddedResults:1,staleSaveRejected:true,jobsAfterControls:(await db.all('jobs')).length}};
 const file=new URL('./evidence.json',import.meta.url),data=JSON.stringify(evidence,null,2)+'\n';
 if(process.argv.includes('--write'))await writeFile(file,data);else assert.deepEqual(JSON.parse(await readFile(file,'utf8')),evidence);
 console.log('Passed '+Object.keys(verdicts).length+' grouped checks; SHA256 '+createHash('sha256').update(data).digest('hex'));
}finally{IDBDatabase.prototype.transaction=originalTx;await db.close();}
