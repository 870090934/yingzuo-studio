import {archive} from './frozen-workbench.mjs';
import {emptyStoryboardShot,freezeStoryboard} from '../../../../src/shared/storyboard.ts';
import {newStoryboard,storyboardPresets} from '../../../../src/shared/storyboard-presets.ts';

export async function verify(h) {
 const {assert,page,okay,rpc,records,report,openWorkbench}=h;
 page.setDefaultTimeout(10000);
 const base=newStoryboard(storyboardPresets[0]);
 const plan={...base,shots:[...base.shots.slice(0,3),{...emptyStoryboardShot(),purpose:'联验独立镜',camera:'半身中景'}]};
 const frozen=freezeStoryboard(plan);
 const [a,b,middle]=[
  await archive(h,'原候选 A','#a53d50',frozen[0]),
  await archive(h,'替换候选 B','#32579e',frozen[0]),
  await archive(h,'中间镜候选','#35734b',frozen[1]),
 ];
 const scope={planId:plan.id,planRevision:plan.revision};
 const dep=(op,extra={},tab=page)=>okay('series.dependencies',{request:{op,...scope,...extra}},tab);
 const selected=(tab,name)=>tab.getByRole('button',{name,exact:true});
 const data=()=>records(['assets','images','jobs','creations','templates','cards','meta'].map(table=>({table})));
 async function formal(frame) {
  const identity={planId:plan.id,shotId:frozen[0].shot.id,creationId:frame.creation.id};
  const review=await okay('series.finalSelection',{request:{op:'read',...identity}});
  return okay('series.finalSelection',{request:{op:'select',...identity,creationVersion:review.candidate.creationVersion,
   expectedReviewRevision:review.reviewRevision,requestId:crypto.randomUUID()}});
 }
 await formal(a);
 const prior=(await okay('state')).draft;
 assert.equal((await okay('draft.save',{...prior,expectedDraft:prior,storyboard:plan,batch:'series'})).saved,true);
 await page.reload();
 await page.getByRole('button',{name:/^编辑分镜 · 4 镜$/}).click();
 const panel=page.locator('details[aria-label="系列锚点与依赖"]');
 await panel.getByText('系列锚点与依赖',{exact:true}).click();
 await selected(panel,'读取依赖状态').click();
 const status=panel.getByRole('list',{name:'分镜依赖状态'});
 await status.getByText(/第 4 镜 .*独立镜/).waitFor();
 async function preview(source,target,candidate){
  const form=panel.locator('fieldset');
  await form.getByLabel(/依赖目标镜/).selectOption(plan.shots[target].id);
  await form.getByLabel(/锚点来源镜/).selectOption(plan.shots[source].id);
  if(candidate)await form.getByLabel(/来源候选版本/).selectOption(candidate.creation.id);
  await selected(panel,'预览锚点变更').click();
  const difference=panel.getByRole('region',{name:'锚点变更差异'});
  await difference.waitFor();
  return difference;
 }
 const initial=await data();
 const peer=await openWorkbench();
 const racing=await dep('preview',{expectedRevision:0,choice:{action:'bind',sourceShotId:plan.shots[0].id,
  targetShotId:plan.shots[2].id}},peer);
 const unbound=await preview(0,1);
 await selected(unbound,'取消锚点变更').click();
 assert.deepEqual(await data(),initial);
 const stillUnbound=await preview(0,1);
 await selected(stillUnbound,'确认锚点变更').click();
 await status.getByText(/第 2 镜 .*依赖暂停/).waitFor();
 const late=await rpc('series.dependencies',{request:{op:'confirm',...scope,token:racing.token,operationId:'anchor-cas-late'}},peer);
 assert.equal(late.ok,false);
 assert.match(late.error,/分镜或依赖版本已变化/);
 const filled=await preview(0,1,a);
 await selected(filled,'确认锚点变更').click();
 await status.getByText(/第 2 镜 .*本地锚点已核验/).waitFor();
 const next=await preview(1,2,middle);
 await selected(next,'确认锚点变更').click();
 await status.getByText(/第 3 镜 .*本地锚点已核验/).waitFor();
 const afterBind=await dep('read');
 assert.equal(afterBind.edges[0].edge.candidate.assetVersion,a.sha256);
 assert.equal(afterBind.edges[0].edge.candidate.attemptId,a.job.nativeId);
 assert.equal(afterBind.edges[0].edge.candidate.creationId,a.creation.id);
 await formal(b);
 assert.deepEqual(await dep('read'),afterBind);
 await okay('asset.update',{ids:[a.creation.assetId],patch:{deletedAt:Date.now()}},peer);
 await selected(panel,'刷新依赖状态').click();
 await status.getByText(/第 3 镜 .*依赖暂停/).waitFor();
 const waiting=await dep('read');
 assert.deepEqual(waiting.shots.map(row=>row.state),['independent','waiting','waiting','independent']);
 assert.deepEqual(waiting.edges.map(row=>row.reason),['candidate-unavailable','upstream-waiting']);
 const pending=await preview(0,1,b);
 assert.match(await pending.innerText(),new RegExp(a.creation.id));
 assert.match(await pending.innerText(),new RegExp(b.creation.id));
 await page.evaluate(()=>{
  const send=chrome.runtime.sendMessage.bind(chrome.runtime);
  window.anchorWire=[];
  chrome.runtime.sendMessage=async (payload,...args)=>{
   const tracked=payload.op==='series.dependencies'&&['confirm','check'].includes(payload.request.op);
   if(tracked)window.anchorWire.push(structuredClone(payload.request));
   const result=await send(payload,...args);
   if(tracked&&payload.request.op==='confirm'&&result.ok)throw new Error('联验丢弃已保存的锚点回复');
   return result;
  };
 });
 await selected(pending,'确认锚点变更').click();
 await panel.getByRole('button',{name:/核对锚点原号/}).click();
 await status.getByText(/第 3 镜 .*本地锚点已核验/).waitFor();
 const wire=await page.evaluate(()=>window.anchorWire);
 assert.deepEqual(wire.map(row=>row.op),['confirm','check']);
 assert.equal(wire[0].operationId,wire[1].operationId);
 const restored=await dep('read');
 assert.equal(restored.edges.find(row=>row.edge.targetShotId===plan.shots[1].id).edge.candidate.assetVersion,b.sha256);
 await okay('asset.update',{ids:[middle.creation.assetId],patch:{deletedAt:Date.now()}},peer);
 const rejectPurge=await rpc('asset.purge',{id:middle.creation.assetId},peer);
 assert.equal(rejectPurge.ok,false);
 assert.match(rejectPurge.error,/仍被.*引用/);
 assert.equal((await records([{table:'creations',key:middle.creation.id}]))[0].id,middle.creation.id);
 await okay('asset.update',{ids:[middle.creation.assetId],patch:{deletedAt:null}},peer);
 const backup=await rpc('backup.export',{scope:{type:'all'}});
 assert.equal(backup.ok,false);
 assert.match(backup.error,/ZIP.*无法保留系列依赖/);
 const jobsBefore=await records([{table:'jobs'}]);
 const generation={kind:'generate',storyboard:plan,storyboardShotIds:[plan.shots[1].id],
  mode:'prompt',prompt:'隔离合成',ratio:'3:4',count:1,batch:'series',provider:'codex',
  inputs:{source:false,recipe:true,identity:false,decompose:false,white:false}};
 const draftPreview=await okay('storyboard.preview',{request:generation});
 assert.deepEqual(draftPreview.map(row=>row.shotId),[plan.shots[1].id]);
 assert.deepEqual(await records([{table:'jobs'}]),jobsBefore);
 const refuse=await rpc('job.create',{request:generation});
 assert.equal(refuse.ok,false);
 assert.match(refuse.error,/后继镜依赖需要收据化的参考图槽位/);
 assert.deepEqual(await records([{table:'jobs'}]),jobsBefore);
 report.cases.seriesDependencies={planId:plan.id,original:a.creation.id,originalAssetSha256:a.sha256,replacement:b.creation.id,
  absentCandidateOnlySuspendsSuccessors:true,archivedFormalReplacementDoesNotRebind:true,cancelZeroWrites:true,
  operationId:wire[0].operationId,lostResponseQueryOnly:true,staleCrossWindowRejected:true,
  archiveAnchorInRecycleRetained:true,unsupportedFullBackupRefused:true,dependentPreviewAllowed:true,
  dependentDispatchDenied:true,jobsUnchanged:true,
  staleCode:late.errorCode??null,dispatchCode:refuse.errorCode??null};
 assert.equal(late.errorCode,'SERIES_DEPENDENCY_STALE');
 assert.equal(refuse.errorCode,'SERIES_DEPENDENCY_ADAPTER');
}
