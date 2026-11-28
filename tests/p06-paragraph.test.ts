import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {templateContentHash} from '../src/background/p06-recipe-source';
import {DraftTargets} from '../src/background/draft-targets';
import {Store} from '../src/background/store';
import {LookDraft,lookDraftId,type Ledger} from '../src/background/look-draft';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../src/shared/defaults';
import type {DraftBinding,DraftChange} from '../src/shared/draft-target';
import type {DraftParagraph,ParagraphAction} from '../src/shared/draft-paragraphs';
import {newStoryboard,storyboardPresets} from '../src/shared/storyboard-presets';

const ref=(p:DraftParagraph)=>({paragraphId:p.paragraphId,expectedRevision:p.paragraphRevision});
async function setup(){
 const db=new Store('paragraph-'+crypto.randomUUID());
 const prefs=structuredClone(DEFAULT_PREFS);prefs.generationExtraPrompt='EXTRA_A';
 const plan=newStoryboard(storyboardPresets[0]);
 const board=new LookDraft(db,{get:async()=>({prefs,draft:{sourceId:'img',storyboard:plan}}),set:async()=>{}});
 const ledger=await board.start();
 const blob=new Blob(['s2'],{type:'image/png'});await db.saveAsset({id:'img',name:'合成',kind:'source',mime:blob.type,width:1,height:1,size:2,createdAt:1,tags:[],collection:'',favorite:false,blob,thumb:blob});
 const service=new DraftTargets(db,()=>board.initialLedger());
 const a=await service.create('create','测试',{kind:'single'},'img');
 const read=()=>service.read(a,'tab');
 const binding=(v:DraftBinding)=>({draftId:v.draftId,scope:v.scope,draftRevision:v.draftRevision});
 async function save(change:DraftChange){
  const t=binding(await read());const p=await service.preview(t,change,'tab'),op=crypto.randomUUID();
  const r=await service.confirm(t,p.previewId,p.previewDigest,op,'tab');
  assert.deepEqual(await service.confirm(t,p.previewId,p.previewDigest,op,'tab'),r);
  return r;
 }
 const act=(intent:ParagraphAction)=>save({kind:'paragraph',intent});
 async function blocks(texts:string[]){
  const row=(await db.get('meta',lookDraftId))!.value as Ledger;
  await board.set({draft:{...row.draft,inputs:{identity:false,source:false,decompose:false,white:false,recipe:true,useExtraPrompt:true,parameters:texts.map((text,i)=>({id:['lighting','camera_variation'][i],name:['用光','镜头'][i],text}))}}});
 }
 return {db,a,service,binding,read,save,act,blocks,ledger,plan,board};
}
test('ED-04/05/06 已采用源、手改同文、候选版本、锁和来源退出',async()=>{
 const f=await setup();await f.blocks(['2:1','同文']);await f.act({action:'sync'});
 let [light,camera]=(await f.read()).editor!.paragraphs;
 await f.act({action:'edit',...ref(light),text:'2:1'});const r7=light.source;
 await f.blocks(['4:1','新镜']);await f.act({action:'sync'});
 [light,camera]=(await f.read()).editor!.paragraphs;
 assert.equal(light.manuallyEdited,true);assert.equal(light.originalText,'2:1');assert.equal(light.currentText,'2:1');assert.deepEqual(light.source,r7);
 assert.equal(light.latestText,'4:1');assert.equal(camera.currentText,'新镜');
 await f.act({action:'restoreAuto',...ref(light)});light=(await f.read()).editor!.paragraphs[0];
 assert.equal(light.originalText,'4:1');assert.equal(light.currentText,'4:1');assert.notDeepEqual(light.source,r7);
 await f.act({action:'lock',...ref(light),value:true});light=(await f.read()).editor!.paragraphs[0];
 await f.act({action:'edit',...ref(light),text:'锁内手写'});await f.blocks([]);await f.act({action:'sync'});
 [light,camera]=(await f.read()).editor!.paragraphs;
 assert.equal(light.state,'detached');assert.equal(light.currentText,'锁内手写');assert.equal(camera.state,'removed');
 await f.blocks(['重选','重选镜']);await f.act({action:'sync'});assert.equal((await f.read()).editor!.paragraphs[1].state,'removed');
 await assert.rejects(f.act({action:'restoreAuto',...ref((await f.read()).editor!.paragraphs[0])}),/LOCKED/);await f.db.close();
});
test('ED-03/08/15 空值、清空、删除、排除与自由全文分开持久，真实请求编译保留独立输入',async()=>{
 const f=await setup();await f.blocks([]);
 await f.act({action:'insert',text:'EXCLUDED'});await f.act({action:'insert',text:'KEEP'});
 let [p,q]=(await f.read()).editor!.paragraphs;
 await f.act({action:'participate',...ref(p),value:false});
 let output=await f.service.output(f.binding(await f.read()),'tab');
 assert.match(output.compiled,/KEEP/);assert.match(output.compiled,/EXTRA_A/);assert.doesNotMatch(output.compiled,/EXCLUDED/);
 const full='  EXCLUDED\r\n\r\nKEEP é🌗  ';
 await f.save({kind:'text',text:full});const unmapped=await f.read();
 assert.equal(unmapped.text,full);assert.equal(unmapped.editor!.paragraphs[0].participates,false);
 await assert.rejects(f.service.output(f.binding(unmapped),'tab'),/UNMAPPED_FULL_TEXT/);
 await f.act({action:'panel',value:false});output=await f.service.output(f.binding(await f.read()),'tab');
 assert.match(output.compiled,/EXTRA_A/);assert.doesNotMatch(output.compiled,/EXCLUDED|KEEP/);
 await f.act({action:'restoreStructured'});await f.act({action:'panel',value:true});[p,q]=(await f.read()).editor!.paragraphs;
 await f.act({action:'edit',...ref(q),text:''});assert.equal((await f.read()).editor!.clearIntent,false);
 await f.act({action:'clear'});const reopened=await f.service.read(f.a,'fresh');
 assert.ok(reopened.editor!.clearIntent);assert.equal(reopened.text,'');assert.equal(reopened.editor!.paragraphs.length,2);
 await f.act({action:'restoreStructured'});await f.act({action:'remove',...ref(p)});const tomb=(await f.read()).editor!.paragraphs[0];
 assert.equal(tomb.state,'removed');await f.act({action:'restore',...ref(tomb)});const restored=(await f.read()).editor!.paragraphs[0];
 assert.equal(restored.paragraphId,p.paragraphId);assert.equal(restored.participates,false);await f.db.close();
});
test('相同照片和块摘要不能替代来源账本；逐镜预览按组照和指定镜号编译',async()=>{
 const f=await setup();await f.blocks(['LIGHT_CHECK']);await f.act({action:'sync'});
 const target=f.binding(await f.read());assert.match((await f.service.output(target,'tab')).compiled,/LIGHT_CHECK/);
 const ledger=(await f.db.get('meta',lookDraftId))!.value as Ledger;
 await f.db.put('meta',{id:lookDraftId,value:{...ledger,creationKey:'replacement'}});
 await assert.rejects(f.service.output(target,'tab'),/SOURCE_STALE/);
 const group=await f.service.create('series','组照',{kind:'seriesGlobal',planId:f.plan.id,planRevision:f.plan.revision},'img');
 const shot=await f.service.read({...group,scope:{kind:'seriesShot',planId:f.plan.id,planRevision:f.plan.revision,shotId:f.plan.shots[0].id}},'shot');
 const change=await f.service.preview(f.binding(shot),{kind:'paragraph',intent:{action:'insert',text:'SHOT_LOCAL'}},'shot');
 await f.service.confirm(f.binding(shot),change.previewId,change.previewDigest,'shot-edit','shot');
 const output=await f.service.output(await f.service.read({draftId:shot.draftId,scope:shot.scope},'shot'),'shot');
 assert.equal(output.outputs.length,1);assert.match(output.compiled,/SHOT_LOCAL/);await f.db.close();
});
test('来源撤回的恢复与撤销拒绝整组，确认前换源同样零写',async()=>{
 const f=await setup();await f.blocks(['光影']);await f.act({action:'sync'});
 const initial=(await f.read()).editor!.paragraphs[0];const op=await f.act({action:'remove',...ref(initial)});
 const removed=await f.read(),row=removed.editor!.paragraphs[0];
 const restore:DraftChange={kind:'paragraph',intent:{action:'restore',...ref(row)}};
 const undo:DraftChange={kind:'undo',originalOperationId:op.operationId};
 const t=f.binding(removed);
 const previews=await Promise.all([restore,undo].map(change=>f.service.preview(t,change,'tab')));
 await f.blocks([]);
 for(const [i,change] of [restore,undo].entries()){
  const preview=previews[i],id=crypto.randomUUID();
  await assert.rejects(f.service.confirm(t,preview.previewId,preview.previewDigest,id,'tab'),/SOURCE_STALE/);
  await assert.rejects(f.service.preview(t,change,'tab'),/SOURCE_STALE/);
  assert.deepEqual(await f.service.check(id,f.a),{state:'unknown'});assert.deepEqual((await f.read()).editor,removed.editor);
 }
 await f.blocks(['光影']);
 for(const preview of previews){
  const id=crypto.randomUUID();await assert.rejects(f.service.confirm(t,preview.previewId,preview.previewDigest,id,'tab'),/SOURCE_STALE|STALE_PREVIEW/);
  assert.deepEqual(await f.service.check(id,f.a),{state:'unknown'});
 }
 await assert.rejects(f.service.preview(t,undo,'tab'),/SOURCE_STALE/);
 assert.deepEqual((await f.read()).editor,removed.editor);
 const fresh=await f.service.preview(t,restore,'tab');
 const rebound=fresh.editorAfter!.paragraphs[0];
 assert.notDeepEqual(rebound.source,initial.source);assert.equal(rebound.originalText,initial.originalText);
 await f.service.confirm(t,fresh.previewId,fresh.previewDigest,crypto.randomUUID(),'tab');
 assert.deepEqual((await f.read()).editor!.paragraphs[0],rebound);await f.db.close();
});
test('普通未建账单张的有效正文只读，无临时账本身份冲突',async()=>{
 const f=await setup();await f.db.remove('meta',lookDraftId);
 await f.act({action:'insert',text:'LEGACY_PANEL'});const target=f.binding(await f.read());
 assert.match((await f.service.output(target,'tab')).compiled,/LEGACY_PANEL/);
 assert.equal(await f.db.get('meta',lookDraftId),undefined);await f.db.close();
});
test('撤销本镜首个覆盖后恢复继承，之后系列修改继续作用到本镜',async()=>{
 const f=await setup(),scope={kind:'seriesGlobal' as const,planId:f.plan.id,planRevision:f.plan.revision};
 const group=await f.service.create('group','系列',scope,'img'),shot={draftId:group.draftId,scope:{...scope,kind:'seriesShot' as const,shotId:f.plan.shots[0].id}};
 const change=async(target:typeof shot|typeof group,c:DraftChange)=>{
  const b=f.binding(await f.service.read(target,'w'));const p=await f.service.preview(b,c,'w');return f.service.confirm(b,p.previewId,p.previewDigest,crypto.randomUUID(),'w');
 };
 await change(group,{kind:'text',text:'系列初稿'});const op=await change(shot,{kind:'text',text:'本镜覆盖'});
 await change(shot,{kind:'undo',originalOperationId:op.operationId});assert.ok((await f.service.read(shot,'w')).inherited);
 await change(group,{kind:'text',text:'系列新稿'});assert.equal((await f.service.read(shot,'w')).text,'系列新稿');await f.db.close();
});
test('稳定段、重排、跨稿拒绝、相同文本独立和精确撤销',async()=>{
 const f=await setup();await f.act({action:'insert',text:'相同'});await f.act({action:'insert',text:'相同'});
 const [one,two]=(await f.read()).editor!.paragraphs;
 const op=await f.act({action:'edit',...ref(one),text:'独立'});await f.act({action:'edit',...ref(two),text:'后来'});
 await f.save({kind:'undo',originalOperationId:op.operationId});let rows=(await f.read()).editor!.paragraphs;
 assert.deepEqual(rows.map(p=>p.currentText),['相同','后来']);assert.ok(rows[0].paragraphRevision>op.draftRevision);
 await assert.rejects(f.act({action:'edit',...ref(one),text:'过期'}),/STALE_PARAGRAPH/);
 await f.act({action:'reorder',order:[two.paragraphId,one.paragraphId]});rows=(await f.read()).editor!.paragraphs;
 assert.equal(rows[0].paragraphId,two.paragraphId);const b=await f.service.create('other','乙',{kind:'single'},'img');
 await f.service.read(b,'other');await assert.rejects(f.service.preview(f.binding(b),{kind:'paragraph',intent:{action:'remove',...ref(rows[0])}},'other'),/SCOPE_MISMATCH/);
 await f.db.close();
});

test('S3 精确配方走原编译器一次，显式排除不影响同文手稿，更新模板须重采',async()=>{
 const f=await setup();
 try{
  const template={...structuredClone(DEFAULT_TEMPLATES[0]),kind:'generation' as const,id:'s3-template',version:1,instruction:'MARK_S3_RECIPE'};
  await f.db.put('templates',template);
  const draft={...f.ledger.draft,inputs:{identity:false,source:false,decompose:false,white:false,recipe:true,generationRecipeId:template.id,includePanelPrompt:true}};
  await f.board.set({draft});
  await assert.rejects(f.act({action:'syncRecipe'}),/SOURCE_UNMAPPED/);
  const stamp={id:template.id,version:template.version,digest:await templateContentHash(template)};
  await f.board.set({draft},[],{draft},stamp);
  const pinned=await f.read();
  const newer={...template,version:2,instruction:'VERSION_TWO'};
  await f.db.put('templates',newer);
  await assert.rejects(f.service.output(f.binding(pinned),'tab'),/SOURCE_STALE/);
  assert.equal((await f.read()).draftRevision,pinned.draftRevision);
  await f.board.set({prefs:{...f.ledger.prefs,quick:{...f.ledger.prefs.quick,characterId:'other-subject'}}});
  await assert.rejects(f.service.output(f.binding(pinned),'tab'),/SOURCE_UNMAPPED/);
  assert.equal((await f.read()).draftRevision,pinned.draftRevision);
  await f.board.set({prefs:f.ledger.prefs});
  await f.db.put('templates',template);
  await f.board.set({draft},[],{draft},stamp);
  await f.act({action:'syncRecipe'});
  const baseline=await f.read();
  assert.equal(baseline.editor!.paragraphs.length,1);
  const row=baseline.editor!.paragraphs[0];
  assert.equal(row.originalText,'MARK_S3_RECIPE');
  const out=async()=>f.service.output(f.binding(await f.read()),'tab');
  assert.equal((await out()).compiled.split('MARK_S3_RECIPE').length-1,1);
  await f.board.set({draft},[],{draft},stamp);
  assert.equal((await f.act({action:'syncRecipe'})).changed,false);
  await f.act({action:'insert',text:row.originalText});
  assert.equal((await out()).compiled.split('MARK_S3_RECIPE').length-1,2);
  await f.act({action:'participate',...ref(row),value:false});
  assert.equal((await out()).compiled.split('MARK_S3_RECIPE').length-1,1);
  const masked=(await f.read()).editor!.paragraphs[0];
  await f.act({action:'participate',...ref(masked),value:true});
  await f.db.put('templates',{...template,version:2,instruction:'NEW_CONTENT'});
  await assert.rejects(out(),/SOURCE_STALE/);
  await assert.rejects(f.act({action:'syncRecipe'}),/SOURCE_STALE/);
 }finally{await f.db.close();}
});

test('S3 单张本地试算只读取已选择的身份、样片和保留项，撤回后不再展示',async()=>{
 const f=await setup();
 try{
  const current=(await f.board.current())!;
  await f.db.put('cards',{id:'card-s3',name:'隔离人物',description:'S3_CARD_DETAIL',tags:[],versions:[],sourceIds:['img'],mainSourceId:'img',createdAt:1,updatedAt:1});
  const inputs={identity:true,source:false,decompose:false,white:false,recipe:true};
  const prefs={...current.prefs,quick:{...current.prefs.quick,characterId:'card-s3',preserveFrom:{identity:['S3_IDENTITY_LOCK'],reference:[]}}};
  await f.board.set({draft:{...current.draft,inputs}});
  await assert.rejects(f.service.output(f.binding(await f.read()),'tab'),/请先选择人物卡/);
  await f.board.set({draft:{...current.draft,inputs},prefs});
  await f.act({action:'insert',text:'S3_CONTENT'});
  const compose=async()=>f.service.output(f.binding(await f.read()),'tab');
  const active=await compose();
  assert.match(active.compiled,/S3_IDENTITY_LOCK/);
  assert.doesNotMatch(active.compiled,/第1张图是画面参考/);
  await f.board.set({draft:{...current.draft,inputs:{...inputs,identity:false,source:true}}});
  const switched=await compose();
  assert.doesNotMatch(switched.compiled,/S3_IDENTITY_LOCK|S3_CARD_DETAIL/);
  assert.match(switched.compiled,/第1张图是画面参考/);
 }finally{await f.db.close();}
});
