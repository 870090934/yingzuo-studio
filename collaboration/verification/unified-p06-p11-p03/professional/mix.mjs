import {assertProfessionalMixPreview,professionalMixExclusions} from '../../../../src/shared/professional-mix.ts';

export async function verify({assert,okay,report,openWorkbench,page,records}){
  const state=await okay('state');
  await okay('draft.save',{...state.draft,expectedDraft:state.draft,prompt:'保留手写灯位',promptEdited:true});
  await okay('prefs.save',{prefs:{quick:{ratio:'1:1'}}});
  await okay('portraitLook.open',{schema:2});
  const libraries=await okay('parameters.list');
  const module=(id,selections)=>({id,libraryVersion:libraries.find(l=>l.id===id).config.library.version,
    preset:'',choice:{selections,custom_values:{}}});
  const save=(name,modules)=>okay('template.save',{template:{id:'',name,kind:'generation',category:'摄影组合',
    instruction:'本地组合',mode:'prompt',ratio:'auto',count:1,batch:'variants',identityStrategy:'none',
    change:[],preserve:[],variables:[],version:0,isDefault:false,sortOrder:0,createdAt:0,updatedAt:0,photography:{schema:1,modules}}});
  const primary=await save('主方案',[module('camera_variation',{aspect_ratio:['R02'],focal_length:['F02']}),module('lighting',{CR:['CR03']})]);
  const secondary=await save('辅方案',[module('camera_variation',{aspect_ratio:['R02'],focal_length:['F05']})]);
  const ratio='camera_variation/aspect_ratio',focal='camera_variation/focal_length',contrast='lighting/CR';
  const sources=[{id:primary.id,version:primary.version,role:'main'},{id:secondary.id,version:secondary.version,role:'auxiliary'}];
  const review=extra=>okay('professionalMix.review',{request:{sources,scope:{kind:'workbench'},...extra}});
  const tables=['templates','jobs','meta','creations','cards','assets'];
  const snapshot=()=>records(tables.map(table=>({table})));
  const before=await snapshot();
  const rows=(await review({})).view.rows;
  assert.deepEqual(rows.find(r=>r.key===ratio).options[0].sources.map(s=>s.id),[primary.id,secondary.id]);
  assert.equal(rows.find(r=>r.key===focal).status,'conflict');
  assert.equal((await review({selected:[ratio,contrast]})).handoff,undefined);
  const {handoff}=await review({selected:[ratio]});
  assert.deepEqual(await snapshot(),before);
  const tab2=await openWorkbench();
  const session=async tab=>okay('agent.open',{planId:handoff.source.id},tab);
  const first=await session(page), second=await session(tab2);
  const excluded=professionalMixExclusions(handoff,first.plan);
  const unwrap=envelope=>{assert.equal(envelope.ok,true,envelope.reason);return envelope.value;};
  const preview=async(id,tab)=>unwrap(await okay('agent.preview',{sessionId:id,excluded},tab));
  const a=await preview(first.sessionId,page), b=await preview(second.sessionId,tab2);
  assertProfessionalMixPreview(handoff,a);
  const confirm={sessionId:first.sessionId,token:a.token,operationId:'union-mix-original'};
  const applied=unwrap(await okay('agent.confirm',confirm));
  assert.deepEqual(unwrap(await okay('agent.confirm',confirm)),applied);
  assert.deepEqual(await okay('agent.confirm',{sessionId:second.sessionId,token:b.token,operationId:'union-mix-stale'},tab2),
    {ok:false,reason:'STALE'});
  assert.equal((await okay('state')).prefs.quick.ratio,'3:4');
  const request={sessionId:first.sessionId,originalOperationId:applied.operationId};
  const undo=unwrap(await okay('agent.undoPreview',request));
  const undone=unwrap(await okay('agent.undoConfirm',{...request,token:undo.token,operationId:'union-mix-undo'}));
  const final=await okay('state');
  assert.equal(undone.originalOperationId,applied.operationId);
  assert.equal(final.prefs.quick.ratio,'1:1');
  assert.equal(final.draft.prompt,'保留手写灯位');
  assert.deepEqual(final.jobs,[]);
  assert.deepEqual(final.templates.find(item=>item.id===primary.id),primary);
  for(const template of state.templates)assert.deepEqual(final.templates.find(item=>item.id===template.id),template);
  report.cases.mix={sources,same:[ratio],conflict:focal,crossOwnerHandoff:false,zeroWriteTables:tables,
    applied:applied.operationId,undoOf:undone.originalOperationId,staleTab:'STALE',ratio:['1:1','3:4','1:1'],
    handWritten:final.draft.prompt,protectedRecipes:state.templates.length};
}
