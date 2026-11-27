import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {createG2Fixture} from '../global-agent-g2-host/fixture';
import {assetSummary,createAgentSession,readonlyAgentReader,type AgentScope} from '../../../src/background/global-agent';
import {lookDraftId,type Ledger} from '../../../src/background/look-draft';
import {workspaceParameterLibraries} from '../../../src/shared/parameter-catalog';
import {newStoryboard} from '../../../src/shared/storyboard-presets';
import type {ReadRequest} from '../../../src/shared/global-agent';
import type {AssetMeta} from '../../../src/shared/types';
import {directorProfessionalContract as pack} from '../../../src/shared/global-agent-professional/professional-contract';

const {store,auth,db}=await createG2Fixture();
try {
  const board=newStoryboard();
  const ledger=(await store.get('meta',lookDraftId))!.value as Ledger;
  ledger.draft.storyboard=board;
  await store.put('meta',{id:lookDraftId,value:ledger});
  const image:AssetMeta={id:'sample',name:'合成服装参考',kind:'source',mime:'image/png',size:4,width:2,height:2,
    createdAt:1,tags:[],favorite:false,collection:'',sourceUrl:'local-only',pageUrl:'local-only'};
  await store.put('assets',image);
  await store.put('cards',{id:'portrait-a',name:'人物甲',createdAt:1,updatedAt:3,sourceIds:[],mainSourceId:'',
    tags:[],description:'本地数据',versions:[],activeVersionId:'v1'});
  const {id,revision}=await assetSummary(image);
  const assetRef={id,revision};
  const planRef={id:board.id,revision:String(board.revision)};
  const scope:AgentScope={workspaceId:'synthetic',sessionId:'reader',revision:1,expiresAt:100,
    owners:[...Object.keys(workspaceParameterLibraries),'art_style'],draft:{id:auth.creationKey,revision:String(ledger.revision)},
    storyboard:planRef,shotIds:[board.shots[0].id],assets:{selected:[image.id],catalogue:false,syntheticExport:[]},
    cardIds:['portrait-a'],history:[],jobIds:[]};
  const host=createAgentSession(readonlyAgentReader(db),()=>scope,workspaceParameterLibraries,()=>1);
  const samples:ReadRequest[]=[
    {tool:'list_capabilities'}, {tool:'search_cards',query:'人物甲'}, {tool:'read_context',owners:['lighting']},
    {tool:'search_assets',query:'合成',types:['source']}, {tool:'read_asset',assetRef,purpose:'inspect'},
    {tool:'search_library',owner:'lighting',query:'CR03'}, {tool:'read_storyboard',planRef},
  ];
  const checks=[];
  for(const request of samples) {
    const definition=pack.tools.find(t=>t.tool===request.tool)!;
    const reply=await host.read(request);
    assert.ok(reply.ok,request.tool);
    if('items' in reply.data)assert.ok(reply.data.items.length>0,request.tool);
    checks.push({name:request.tool+' input',schema:definition.inputSchema,value:request,valid:true},
      {name:request.tool+' output',schema:definition.dataSchema,value:reply.data,valid:true},
      {name:request.tool+' extra authority',schema:definition.inputSchema,value:{...request,approved:true},valid:false});
  }
  const inspect=pack.tools.find(t=>t.tool==='read_asset')!;
  checks.push({name:'inspect-only',schema:inspect.inputSchema,value:{tool:'read_asset',assetRef,purpose:'synthetic-export'},valid:false});
  const inspectResult=await host.read({tool:'read_asset',assetRef,purpose:'inspect'});
  assert.ok(inspectResult.ok);
  checks.push({name:'private source excluded',schema:inspect.dataSchema,value:{...inspectResult.data,sourceUrl:image.sourceUrl},valid:false});
  const registry=await host.read({tool:'list_capabilities'});
  assert.ok(registry.ok);
  const discovered=new Set(registry.data.flatMap(row=>row.operations));
  for(const op of [...pack.stageRouting.humanDiscovery,...pack.stageRouting.humanProbe,...pack.stageRouting.humanSettings,...pack.stageRouting.humanPreparation]) {
    assert.ok(!discovered.has(op),op);
  }
  const overlong=await host.read({tool:'search_library',owner:'lighting',query:'📷'.repeat(101)});
  assert.ok(!overlong.ok && overlong.code==='DENIED');
  for(const tool of pack.tools) {
    if(tool.registry===null){assert.equal(tool.tool,'list_capabilities');continue;}
    const key=tool.registry.replace('{owner}','lighting');
    assert.ok(registry.data.find(c=>c.capabilityId===key)?.operations.includes(tool.tool),key);
  }
  for(const target of pack.specialOwners)assert.ok(registry.data.some(row=>row.owner===target.owner),target.owner);
  for(const target of pack.ownerTargets) {
    const found=await host.read({tool:'search_library',owner:target.owner,query:target.example});
    assert.ok(found.ok && found.data.items.some(o=>o.id===target.example&&o.variable===target.field),target.example);
  }
  const blocked=await host.read({tool:'read_context',owners:['art_style']});
  assert.ok(!blocked.ok && blocked.code==='BLOCKED_MAPPING');
  scope.assets.selected=[];scope.revision++;
  const revoked=await host.read({tool:'read_asset',assetRef,purpose:'inspect'});
  assert.ok(!revoked.ok && revoked.code==='DENIED');
  assert.deepEqual(await store.all('jobs'),[]);
  console.log(JSON.stringify(checks));
} finally {await store.close();}
