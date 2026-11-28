import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkflow,effectiveSeriesShot,selectedSeriesShots,workflowUpdate} from './studio-workflows.js';
import {readStudioAgentProjection} from './studio-agent-adapter.js';

const run=(state,type,input={})=>workflowUpdate(state,{type,...input});

test('overall can run without categories and readback keeps its own source',()=>{
  let state=run(createWorkflow(),'reverse-config',{patch:{source:'glass',categories:[],overall:true}});
  state=run(state,'reverse-run');
  const batch=state.reverse.jobs.at(-1);
  state=run(state,'reverse-config',{patch:{source:'portrait'}});
  assert.equal(batch.source,'glass');
  assert.deepEqual(batch.rows.map(row=>[row.category,row.track]),[['整体提示词','text']]);
  const noWork=run(state,'reverse-config',{patch:{overall:false}});
  const rejected=run(noWork,'reverse-run');
  assert.equal(rejected.revision,noWork.revision);
  assert.equal(rejected.last.ok,false);
});

test('retry only changes failed text track and keeps original output identity',()=>{
  let state=run(createWorkflow(),'reverse-config',{patch:{overall:false,categories:['场景'],globalMode:'图文'}});
  state=run(state,'reverse-run');
  const batch=state.reverse.jobs.at(-1);
  const text=batch.rows.find(row=>row.track==='text');
  const image=batch.rows.find(row=>row.track==='image');
  state=run(state,'reverse-retry',{batch:batch.id,id:text.id});
  assert.strictEqual(state.reverse.jobs.at(-1).rows.find(row=>row.id===image.id),image);
  assert.equal(state.reverse.jobs.at(-1).rows.find(row=>row.id===text.id).attempt,2);
  assert.equal(run(state,'reverse-retry',{batch:batch.id,id:image.id}).revision,state.revision);
});

test('local asset reference defaults off and returns to same underlying asset when toggled',()=>{
  let state=run(createWorkflow(),'upload',{files:[{id:'file-test',type:'image/png',size:130,label:'verified.png'}]});
  state=run(state,'reference-link',{id:'file-test',group:'样片'});
  const row=state.linkedReferences[0];
  assert.equal(row.include,false);
  assert.strictEqual(run(state,'reference-link',{id:'file-test',group:'样片'}),state);
  state=run(state,'reference-include',{id:row.id,include:true});
  assert.deepEqual(state.linkedReferences[0],{...row,include:true});
  state=run(state,'reference-unlink',{id:'file-test'});
  assert.equal(state.linkedReferences.length,0);
  assert.equal(state.localSources[0].id,'file-test');
});

test('repeated overall disposition cannot move an existing proposal to a new scope',()=>{
  let state=run(createWorkflow(),'reverse-run');
  const batch=state.reverse.jobs.at(-1);
  const selected={batch:batch.id,id:batch.rows[0].id,actions:['收录整体正文'],target:'shot-a'};
  state=run(state,'reverse-dispose',selected);
  const duplicate=run(state,'reverse-dispose',{...selected,target:'shot-b'});
  assert.equal(duplicate.last.ok,false);
  assert.equal(duplicate.reverse.actions.length,1);
  assert.equal(duplicate.reverseProposal.target,'shot-a');
});

test('stable shot identity keeps overrides after reordering and snapshots are isolated',()=>{
  let state=createWorkflow();
  const shot=state.photos[2].id;
  state=run(state,'series-override',{id:shot,text:'保留前景'});
  state=run(state,'series-save',{selected:[shot]});
  state=run(state,'series-move',{id:shot,step:-1});
  assert.equal(state.photos[1].id,shot);
  assert.equal(state.overrides[shot],'保留前景');
  assert.equal(state.seriesVersions[0].photos[2].id,shot);
});

test('stale recipe revision never writes or advances history',()=>{
  const state=createWorkflow();
  const row=state.recipes[0];
  const stale=run(state,'recipe-save',{id:row.id,expected:row.rev-1,draft:{...row,name:'不会写入'}});
  assert.strictEqual(stale.recipes,state.recipes);
  assert.strictEqual(stale.savedRecipeVersions,state.savedRecipeVersions);
  assert.equal(stale.revision,state.revision);
});

test('lock change rejects old preview and an original operation is reverted only once',()=>{
  let state=run(createWorkflow(),'mix-preview',{scope:'当前镜头'});
  const preview=state.pendingConflict.id;
  const apply={preview,choice:'采用辅助',approved:true};
  const locked=run(state,'lock-field',{id:'CR',lock:true});
  assert.equal(run(locked,'conflict-confirm',apply).receipts.length,0);
  state=run(state,'conflict-confirm',apply);
  assert.equal(run(state,'conflict-confirm',apply).receipts.length,1);
  const op=state.receipts[0];
  assert.equal(run(run(state,'lock-field',{id:'CR',lock:true}),'conflict-undo',{id:op.id}).last.ok,false);
  state=run(state,'conflict-undo',{id:op.id});
  assert.equal(state.semanticValue,op.before);
  assert.equal(run(state,'conflict-undo',{id:op.id}).last.ok,false);
});

test('no visual output means the locally frozen plan remains unsubmitted',()=>{
  const snapshot={photos:['base'],text:'只改光线'};
  let state=run(createWorkflow(),'preflight-freeze',{snapshot});
  snapshot.photos.push('changed-after-freeze');
  const record=state.frozenPreflights[0];
  assert.deepEqual(record.snapshot.photos,['base']);
  assert.equal(record.bill,'未知');
  assert.equal(record.execution,'未发起');
  state=run(state,'retouch-patch',{patch:{refs:[state.retouch.base]}});
  assert.equal(run(state,'retouch-preview').retouch.candidate,null);
});

test('role tool contract is read-only and exposes no approved command or input bytes',()=>{
  const state=createWorkflow();
  const payload=readStudioAgentProjection(state,'director');
  assert.equal(payload.authority,'none');
  assert.ok(payload.operations.filter(row=>row.mode==='write').every(row=>row.state==='host-required'));
  assert.ok(!JSON.stringify(payload).includes(state.roles[0].instruction));
  assert.deepEqual(readStudioAgentProjection(state,'unregistered'),{ok:false,code:'ROLE_UNKNOWN'});
});

test('local tasks retain original operation and never report a result after simulated disconnect',()=>{
  const draft={title:'确认输出',mode:'系列',source:'source-by-id',outputs:['白模'],plan:{target:'shot-1',photos:['unrelated'],text:'未用'}};
  let state=run(createWorkflow(),'execution-create',draft);
  const first=state.executionDrafts[0];
  assert.deepEqual(first.plan.photos,['source-by-id']);
  assert.equal(first.plan.text,'');
  assert.equal(run(state,'execution-create',draft).executionDrafts.length,1);
  assert.equal(run(state,'execution-create',{...draft,title:'一键生成'}).last.ok,false);
  state=run(state,'execution-transition',{id:first.id,command:'disconnect'});
  state=run(state,'execution-transition',{id:first.id,command:'check'});
  assert.equal(state.executionDrafts.length,1);
  assert.deepEqual(state.executionDrafts.map(row=>[row.id,row.status,row.checks]),[[first.id,'模拟待核对',1]]);
});

test('series preview uses an explicit stable-ID scope and preserves the selected order',()=>{
  let state=createWorkflow();
  const shot=state.photos[2].id,selected=[state.photos[0].id,state.photos[1].id];
  for(const [scope,ids] of [['current',[shot]],['selected',selected],['all',state.photos.map(row=>row.id)]]){
    state=run(state,'series-execution',{scope});
    assert.deepEqual(selectedSeriesShots(state,shot,selected).map(row=>row.id),ids);
  }
  state=run(state,'series-move',{id:shot,step:-1});
  state=run(state,'series-execution',{scope:'current'});
  assert.equal(selectedSeriesShots(state,shot,selected)[0].id,shot);
});

test('series inherits actual global text and anchor while a locked override rejects later writes',()=>{
  let state=createWorkflow();
  const id=state.photos[2].id;
  state=run(state,'series-override',{id:'series',text:'全局基准'});
  state=run(state,'series-config',{id:'series',patch:{anchor:'glass'}});
  assert.equal(effectiveSeriesShot(state,id).text,'全局基准');
  assert.equal(effectiveSeriesShot(state,id).anchor,'glass');
  state=run(state,'series-config',{id,patch:{inherit:false,anchor:'lamp'}});
  state=run(state,'series-override',{id,text:'本镜覆盖'});
  state=run(state,'series-config',{id,patch:{locked:true}});
  const rejected=run(state,'series-override',{id,text:'禁止写入'});
  assert.equal(rejected.revision,state.revision);
  assert.equal(effectiveSeriesShot(rejected,id).text,'本镜覆盖');
  assert.equal(effectiveSeriesShot(rejected,id).anchor,'lamp');
  assert.equal(run(state,'series-delete',{id}).revision,state.revision);
});
